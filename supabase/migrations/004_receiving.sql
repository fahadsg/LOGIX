-- Receiving (warehouse phase 2): inbound notices, counting, put-away.
-- For a database created from an older schema.sql (run after 001–003). Safe to run again.

-- ───────────────────────── receiving: inbound notices (ASN) and their lines
create table if not exists receipts (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  customer_id text not null,
  warehouse_id text not null,
  shipment_id text,                     -- optional inbound shipment this receipt closes
  status text not null default 'Expected' check (status in ('Expected', 'Receiving', 'Completed', 'Cancelled')),
  expected_at date,
  reference text,                       -- the customer's own reference (PO, invoice …)
  notes text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (org_id, id),
  foreign key (org_id, customer_id) references customers(org_id, id),
  foreign key (org_id, warehouse_id) references warehouses(org_id, id),
  foreign key (org_id, shipment_id) references shipments(org_id, id) on delete set null (shipment_id)
);

-- id is '<receipt>/<n>'. Good quantity = received - damaged; it goes to location_id on completion.
create table if not exists receipt_lines (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  receipt_id text not null,
  product_id text not null,
  expected_qty int not null default 0 check (expected_qty >= 0),
  received_qty int not null default 0 check (received_qty >= 0),
  damaged_qty int not null default 0 check (damaged_qty >= 0 and damaged_qty <= received_qty),
  location_id text,
  primary key (org_id, id),
  foreign key (org_id, receipt_id) references receipts(org_id, id) on delete cascade,
  foreign key (org_id, product_id) references products(org_id, id),
  foreign key (org_id, location_id) references locations(org_id, id) on delete set null (location_id)
);
create index if not exists receipt_lines_receipt_idx on receipt_lines(org_id, receipt_id);

alter table receipts      enable row level security;
alter table receipt_lines enable row level security;

-- Completes a receipt in one transaction: good quantities go into stock at their put-away
-- locations and the receipt is closed. Runs with the caller's rights, so RLS still applies.
create or replace function public.complete_receipt(receipt text) returns void
  language plpgsql set search_path = public as $$
declare r receipts; l receipt_lines; good int;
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
    insert into stock (org_id, id, product_id, location_id, quantity, updated_at)
      values (r.org_id, l.product_id || '@' || l.location_id, l.product_id, l.location_id, good, now())
      on conflict (org_id, product_id, location_id) do update set quantity = stock.quantity + excluded.quantity, updated_at = now();
  end loop;
  update receipts set status = 'Completed', completed_at = now() where id = r.id and org_id = r.org_id;
end $$;

grant select, insert, update, delete on receipts, receipt_lines to authenticated;
grant execute on function public.complete_receipt(text) to authenticated;

-- receiving: staff run it; customers can read their own receipts (customer portal comes later)
drop policy if exists "receipts read" on receipts;
create policy "receipts read" on receipts for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
drop policy if exists "receipts staff" on receipts;
create policy "receipts staff" on receipts for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
drop policy if exists "receipt lines read" on receipt_lines;
create policy "receipt lines read" on receipt_lines for select using (org_id = my_org() and (is_staff() or exists (
  select 1 from receipts r where r.org_id = receipt_lines.org_id and r.id = receipt_lines.receipt_id and r.customer_id = my_customer())));
drop policy if exists "receipt lines staff" on receipt_lines;
create policy "receipt lines staff" on receipt_lines for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());

-- Activity log covers receipts too.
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
      when 'receipts' then 'receipt' else tg_table_name end,
    coalesce(r ->> 'id', r ->> 'mode'),
    tg_op,
    diff
  );
  return null;
end $$;

drop trigger if exists receipts_audit on receipts;
create trigger receipts_audit after insert or update or delete on receipts for each row execute function log_change();
