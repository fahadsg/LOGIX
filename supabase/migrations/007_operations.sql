-- Warehouse operations (warehouse phase 5): lots and expiry dates, barcodes, reorder levels,
-- a stock movement ledger and cycle counts.
-- For a database created from an older schema.sql (run after 001–006). Safe to run again.

alter table products add column if not exists barcode text;
alter table products add column if not exists reorder_level int check (reorder_level >= 0);
alter table products add column if not exists track_lots boolean not null default false;
create unique index if not exists products_barcode_idx on products(org_id, barcode) where barcode is not null;

-- Stock is now kept per lot too: the row id (product@location, plus #lot) is the key.
alter table stock add column if not exists lot text check (lot <> '');
alter table stock add column if not exists expires_on date;
alter table stock drop constraint if exists stock_org_id_product_id_location_id_key;
alter table receipt_lines add column if not exists lot text check (lot <> '');
alter table receipt_lines add column if not exists expires_on date;
alter table picks add column if not exists lot text;

-- ───────────────────────── operations: stock movement ledger and cycle counts
-- Every change to stock, with why (receipt, shipment, move, adjust, count) and the document it came from.
-- Append-only. Product and location are kept as text so history survives deletions.
create table if not exists movements (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null default gen_random_uuid()::text,
  at timestamptz not null default now(),
  product_id text not null,
  location_id text not null,
  lot text,
  delta int not null check (delta <> 0),
  reason text not null check (reason in ('receipt', 'shipment', 'move', 'adjust', 'count')),
  ref text,
  actor_id uuid default auth.uid(),
  primary key (org_id, id)
);
create index if not exists movements_product_idx on movements(org_id, product_id, at);

-- A count of part of a warehouse (all of it, or the locations whose code starts with `zone`).
create table if not exists counts (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  warehouse_id text not null,
  zone text,
  status text not null default 'Open' check (status in ('Open', 'Completed', 'Cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (org_id, id),
  foreign key (org_id, warehouse_id) references warehouses(org_id, id)
);

-- One line per stock row expected in the counted locations; lines for goods found there can be added.
create table if not exists count_lines (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,                     -- '<count>/<n>'
  count_id text not null,
  location_id text not null,
  product_id text not null,
  lot text,
  expected_qty int not null default 0 check (expected_qty >= 0),
  counted_qty int check (counted_qty >= 0),
  primary key (org_id, id),
  foreign key (org_id, count_id) references counts(org_id, id) on delete cascade,
  foreign key (org_id, location_id) references locations(org_id, id),
  foreign key (org_id, product_id) references products(org_id, id)
);
create unique index if not exists count_lines_item_idx on count_lines(org_id, count_id, location_id, product_id, coalesce(lot, ''));

-- Stock row id: '<product>@<location>', plus '#<lot>' for lot-tracked stock.
create or replace function public.stock_key(product text, location text, lot text) returns text
  language sql immutable as $$ select product || '@' || location || coalesce('#' || lot, '') $$;

-- Completes a receipt in one transaction: good quantities go into stock at their put-away
-- location (by lot, with expiry, for lot-tracked products), and the receipt closes.
create or replace function public.complete_receipt(receipt text) returns void
  language plpgsql set search_path = public as $$
declare r receipts; l receipt_lines; good int; tracked boolean;
begin
  if not is_staff() then raise exception 'Only staff can receive stock'; end if;
  select * into r from receipts where id = receipt and org_id = my_org() for update;
  if not found then raise exception 'Receipt % not found', receipt; end if;
  if r.status not in ('Expected', 'Receiving') then raise exception 'Receipt % is already %', receipt, lower(r.status); end if;
  for l in select * from receipt_lines where receipt_id = r.id and org_id = r.org_id loop
    good := l.received_qty - l.damaged_qty;
    continue when good <= 0;
    if l.location_id is null or not exists (select 1 from locations where id = l.location_id and org_id = r.org_id and warehouse_id = r.warehouse_id) then
      raise exception 'Choose a location in this warehouse for every received line';
    end if;
    select track_lots into tracked from products where org_id = r.org_id and id = l.product_id;
    if tracked and l.lot is null then raise exception 'Enter the lot number for %', l.product_id; end if;
    insert into stock (org_id, id, product_id, location_id, lot, expires_on, quantity, updated_at)
      values (r.org_id, stock_key(l.product_id, l.location_id, l.lot), l.product_id, l.location_id, l.lot, l.expires_on, good, now())
      on conflict (org_id, id) do update set quantity = stock.quantity + excluded.quantity,
        expires_on = coalesce(stock.expires_on, excluded.expires_on), updated_at = now();
    insert into movements (org_id, product_id, location_id, lot, delta, reason, ref)
      values (r.org_id, l.product_id, l.location_id, l.lot, good, 'receipt', r.id);
  end loop;
  update receipts set status = 'Completed', completed_at = now() where id = r.id and org_id = r.org_id;
end $$;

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
  for pk in select p.picked_qty, p.location_id, p.lot, l.product_id from picks p join order_lines l on l.org_id = p.org_id and l.id = p.line_id
            where l.order_id = o.id and p.org_id = o.org_id and p.picked_qty > 0 loop
    update stock set quantity = quantity - pk.picked_qty, updated_at = now()
      where org_id = o.org_id and id = stock_key(pk.product_id, pk.location_id, pk.lot) and quantity >= pk.picked_qty;
    if not found then raise exception 'Not enough stock of % at %', pk.product_id, pk.location_id; end if;
    insert into movements (org_id, product_id, location_id, lot, delta, reason, ref)
      values (o.org_id, pk.product_id, pk.location_id, pk.lot, -pk.picked_qty, 'shipment', o.id);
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

-- Completes a cycle count in one transaction: every line must be counted; stock is set to the
-- counted quantities and each difference is recorded as a 'count' movement.
create or replace function public.complete_count(p_count text) returns int
  language plpgsql set search_path = public as $$
declare c counts; l count_lines; have int; k text; changed int := 0; exp date;
begin
  if not is_staff() then raise exception 'Only staff can complete counts'; end if;
  select * into c from counts where id = p_count and org_id = my_org() for update;
  if not found then raise exception 'Count % not found', p_count; end if;
  if c.status <> 'Open' then raise exception 'Count % is already %', p_count, lower(c.status); end if;
  if exists (select 1 from count_lines where org_id = c.org_id and count_id = c.id and counted_qty is null) then
    raise exception 'Count every line first';
  end if;
  for l in select * from count_lines where org_id = c.org_id and count_id = c.id loop
    k := stock_key(l.product_id, l.location_id, l.lot);
    select quantity, expires_on into have, exp from stock where org_id = c.org_id and id = k for update;
    have := coalesce(have, 0);
    continue when have = l.counted_qty;
    if l.counted_qty = 0 then
      delete from stock where org_id = c.org_id and id = k;
    else
      insert into stock (org_id, id, product_id, location_id, lot, expires_on, quantity, updated_at)
        values (c.org_id, k, l.product_id, l.location_id, l.lot, exp, l.counted_qty, now())
        on conflict (org_id, id) do update set quantity = excluded.quantity, updated_at = now();
    end if;
    insert into movements (org_id, product_id, location_id, lot, delta, reason, ref)
      values (c.org_id, l.product_id, l.location_id, l.lot, l.counted_qty - have, 'count', c.id);
    changed := changed + 1;
  end loop;
  update counts set status = 'Completed', completed_at = now() where org_id = c.org_id and id = c.id;
  return changed;
end $$;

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
      when 'receipts' then 'receipt' when 'orders' then 'order' when 'service_rates' then 'rate' when 'counts' then 'count' else tg_table_name end,
    coalesce(r ->> 'id', r ->> 'mode', r ->> 'code'),
    tg_op,
    diff
  );
  return null;
end $$;

drop trigger if exists counts_audit on counts;
create trigger counts_audit after insert or update or delete on counts for each row execute function log_change();

grant execute on function public.complete_count(text), public.stock_key(text, text, text) to authenticated;
grant select, insert on movements to authenticated;
grant select, insert, update, delete on counts, count_lines to authenticated;

alter table movements   enable row level security;
alter table counts      enable row level security;
alter table count_lines enable row level security;

drop policy if exists "movements read" on movements;
drop policy if exists "movements staff insert" on movements;
drop policy if exists "counts staff" on counts;
drop policy if exists "count lines staff" on count_lines;
-- operations: staff record movements (never change them); customers read the history of their goods
create policy "movements read" on movements for select using (org_id = my_org() and (is_staff() or exists (
  select 1 from products p where p.org_id = movements.org_id and p.id = movements.product_id and p.customer_id = my_customer())));
create policy "movements staff insert" on movements for insert with check (org_id = my_org() and is_staff());
create policy "counts staff" on counts for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "count lines staff" on count_lines for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
