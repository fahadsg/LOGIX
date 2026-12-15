-- Dispatch (warehouse phase 3): release orders, pick lists, shipping from stock.
-- For a database created from an older schema.sql (run after 001–004). Safe to run again.

-- ───────────────────────── dispatch: release orders, their lines and pick allocations
create table if not exists orders (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  customer_id text not null,
  warehouse_id text not null,
  status text not null default 'Open' check (status in ('Open', 'Picking', 'Shipped', 'Cancelled')),
  destination text not null,
  ship_to text,                         -- recipient / address
  required_at date,
  reference text,
  notes text,
  shipment_id text,                     -- created when the order ships
  created_at timestamptz not null default now(),
  shipped_at timestamptz,
  primary key (org_id, id),
  foreign key (org_id, customer_id) references customers(org_id, id),
  foreign key (org_id, warehouse_id) references warehouses(org_id, id),
  foreign key (org_id, shipment_id) references shipments(org_id, id) on delete set null (shipment_id)
);

create table if not exists order_lines (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,                     -- '<order>/<n>'
  order_id text not null,
  product_id text not null,
  quantity int not null check (quantity >= 1),
  primary key (org_id, id),
  foreign key (org_id, order_id) references orders(org_id, id) on delete cascade,
  foreign key (org_id, product_id) references products(org_id, id)
);
create index if not exists order_lines_order_idx on order_lines(org_id, order_id);

-- Quantity reserved for a line at a location while the order is being picked. id: '<line>@<location>'.
create table if not exists picks (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  line_id text not null,
  location_id text not null,
  quantity int not null check (quantity >= 1),
  picked_qty int not null default 0 check (picked_qty >= 0 and picked_qty <= quantity),
  primary key (org_id, id),
  foreign key (org_id, line_id) references order_lines(org_id, id) on delete cascade,
  foreign key (org_id, location_id) references locations(org_id, id)
);
create index if not exists picks_location_idx on picks(org_id, location_id);

alter table orders        enable row level security;
alter table order_lines   enable row level security;
alter table picks         enable row level security;

-- Ships a picked order in one transaction: picked units leave stock, a shipment is created
-- (origin = warehouse city) and the order closes. Runs with the caller's rights (RLS applies).
create or replace function public.ship_order(p_order text, p_shipment text, p_events jsonb, p_eta timestamptz) returns text
  language plpgsql set search_path = public as $$
declare o orders; pk record; n int; w numeric; pcs int;
begin
  if not is_staff() then raise exception 'Only staff can ship orders'; end if;
  select * into o from orders where id = p_order and org_id = my_org() for update;
  if not found then raise exception 'Order % not found', p_order; end if;
  if o.status <> 'Picking' then raise exception 'Order % is not being picked', p_order; end if;
  select coalesce(sum(p.picked_qty), 0) into n from picks p join order_lines l on l.org_id = p.org_id and l.id = p.line_id where l.order_id = o.id and p.org_id = o.org_id;
  if n = 0 then raise exception 'Nothing has been picked'; end if;
  for pk in select p.picked_qty, p.location_id, l.product_id from picks p join order_lines l on l.org_id = p.org_id and l.id = p.line_id
            where l.order_id = o.id and p.org_id = o.org_id and p.picked_qty > 0 loop
    update stock set quantity = quantity - pk.picked_qty, updated_at = now()
      where org_id = o.org_id and product_id = pk.product_id and location_id = pk.location_id and quantity >= pk.picked_qty;
    if not found then raise exception 'Not enough stock of % at %', pk.product_id, pk.location_id; end if;
  end loop;
  delete from stock where org_id = o.org_id and quantity = 0;
  select coalesce(sum(p.picked_qty * coalesce(pr.weight_kg, 0)), 0), sum(p.picked_qty) into w, pcs
    from picks p join order_lines l on l.org_id = p.org_id and l.id = p.line_id join products pr on pr.org_id = l.org_id and pr.id = l.product_id
    where l.order_id = o.id and p.org_id = o.org_id;
  insert into shipments (org_id, id, customer_id, customer, origin, destination, status, mode, weight_kg, pieces, eta, events)
    select o.org_id, p_shipment, o.customer_id, c.name, wh.city, o.destination, 'Pending', 'Road', greatest(w, 1), greatest(pcs, 1), p_eta, coalesce(p_events, '[]')
    from customers c, warehouses wh where c.org_id = o.org_id and c.id = o.customer_id and wh.org_id = o.org_id and wh.id = o.warehouse_id;
  update orders set status = 'Shipped', shipment_id = p_shipment, shipped_at = now() where org_id = o.org_id and id = o.id;
  return p_shipment;
end $$;

grant select, insert, update, delete on orders, order_lines, picks to authenticated;
grant execute on function public.ship_order(text, text, jsonb, timestamptz) to authenticated;

-- dispatch: staff run it; customers can read their own orders (customer portal comes later)
drop policy if exists "orders read" on orders;
create policy "orders read" on orders for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
drop policy if exists "orders staff" on orders;
create policy "orders staff" on orders for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
drop policy if exists "order lines read" on order_lines;
create policy "order lines read" on order_lines for select using (org_id = my_org() and (is_staff() or exists (
  select 1 from orders o where o.org_id = order_lines.org_id and o.id = order_lines.order_id and o.customer_id = my_customer())));
drop policy if exists "order lines staff" on order_lines;
create policy "order lines staff" on order_lines for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
drop policy if exists "picks staff" on picks;
create policy "picks staff" on picks for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());

-- Activity log covers orders too.
create or replace function public.log_change() returns trigger
  language plpgsql security definer set search_path = public as $$
declare
  n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  r jsonb := coalesce(n, o);
  diff jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_array(o -> k, n -> k)) into diff
      from jsonb_object_keys(n) k
      where k not in ('events', 'org_id', 'updated_at') and (o -> k) is distinct from (n -> k);
    if diff is null then return null; end if;
  end if;
  insert into audit_log (org_id, actor_id, actor_name, entity, entity_id, action, changes)
  values (
    coalesce((r ->> 'org_id')::uuid, (r ->> 'id')::uuid),
    auth.uid(),
    (select full_name from profiles where id = auth.uid()),
    case tg_table_name when 'shipments' then 'shipment' when 'vehicles' then 'vehicle' when 'customers' then 'customer'
      when 'invoices' then 'invoice' when 'rate_cards' then 'rate' when 'profiles' then 'member'
      when 'organizations' then 'company' when 'invitations' then 'invitation'
      when 'drivers' then 'driver' when 'warehouses' then 'warehouse'
      when 'products' then 'product' when 'locations' then 'location' when 'stock' then 'stock'
      when 'receipts' then 'receipt' when 'orders' then 'order' else tg_table_name end,
    coalesce(r ->> 'id', r ->> 'mode'),
    tg_op,
    diff
  );
  return null;
end $$;

drop trigger if exists orders_audit on orders;
create trigger orders_audit after insert or update or delete on orders for each row execute function log_change();
