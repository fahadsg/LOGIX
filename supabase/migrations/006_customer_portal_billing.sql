-- Customer portal and warehouse billing (warehouse phase 4).
-- For a database created from an older schema.sql (run after 001–005). Safe to run again.

-- ───────────────────────── warehouse billing: service rates and daily storage
-- storage: per pallet per day · inbound: per pallet received · outbound: per pallet shipped
create table if not exists service_rates (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  code text not null check (code in ('storage', 'inbound', 'outbound')),
  rate numeric not null check (rate >= 0),
  primary key (org_id, code)
);

-- Pallets each customer held on a day (the day's peak). id: '<day>/<customer>'.
create table if not exists storage_days (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  day date not null,
  customer_id text not null,
  pallets int not null check (pallets >= 0),
  primary key (org_id, id),
  unique (org_id, day, customer_id),
  foreign key (org_id, customer_id) references customers(org_id, id) on delete cascade
);

alter table invoices add column if not exists period_from date;
alter table invoices add column if not exists period_to date;
alter table invoices add column if not exists service_lines jsonb not null default '[]';

-- Default rates for companies that already exist.
insert into service_rates (org_id, code, rate)
  select o.id, c.code, c.rate from organizations o cross join (values ('storage', 0.85), ('inbound', 6), ('outbound', 6)) c(code, rate)
  on conflict do nothing;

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
      when 'receipts' then 'receipt' when 'orders' then 'order' when 'service_rates' then 'rate' else tg_table_name end,
    coalesce(r ->> 'id', r ->> 'mode', r ->> 'code'),
    tg_op,
    diff
  );
  return null;
end $$;

drop trigger if exists service_rates_audit on service_rates;
create trigger service_rates_audit after insert or update or delete on service_rates for each row execute function log_change();

create or replace function public.create_organization(org_name text, full_name text) returns uuid
  language plpgsql security definer set search_path = public as $$
declare oid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then raise exception 'You already belong to a workspace'; end if;
  if coalesce(trim(org_name), '') = '' or coalesce(trim(full_name), '') = '' then raise exception 'Company and name are required'; end if;
  insert into organizations (name) values (trim(org_name)) returning id into oid;
  insert into profiles (id, org_id, email, full_name, role)
    values (auth.uid(), oid, (select email from auth.users where id = auth.uid()), trim(full_name), 'admin');
  insert into rate_cards (org_id, mode, base_fee, per_kg) values (oid, 'Road', 45, 0.35), (oid, 'Air', 120, 2.6), (oid, 'Sea', 300, 0.12);
  insert into service_rates (org_id, code, rate) values (oid, 'storage', 0.85), (oid, 'inbound', 6), (oid, 'outbound', 6);
  return oid;
end $$;

-- Records the pallets each customer holds today (keeps the day's peak). Billing charges storage per pallet-day.
-- Days are counted in Riyadh time. Runs nightly through pg_cron when available, and whenever staff open the portal.
create or replace function public.record_storage(p_org uuid, p_day date) returns int
  language sql security definer set search_path = public as $$
  with x as (
    insert into storage_days (org_id, id, day, customer_id, pallets)
    select s.org_id, p_day::text || '/' || p.customer_id, p_day, p.customer_id, sum(ceil(s.quantity::numeric / p.units_per_pallet))::int
      from stock s join products p on p.org_id = s.org_id and p.id = s.product_id
      where s.org_id = p_org
      group by s.org_id, p.customer_id
    on conflict (org_id, id) do update set pallets = greatest(storage_days.pallets, excluded.pallets)
    returning 1)
  select count(*)::int from x $$;

create or replace function public.record_storage_day() returns int
  language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can record storage'; end if;
  return record_storage(my_org(), (now() at time zone 'Asia/Riyadh')::date);
end $$;

create or replace function public.record_storage_all() returns int
  language sql security definer set search_path = public as $$
  select coalesce(sum(record_storage(id, (now() at time zone 'Asia/Riyadh')::date)), 0)::int from organizations $$;

-- Warehouses a customer may see: where their goods, orders or receipts are.
create or replace function public.my_warehouses() returns setof text
  language sql stable security definer set search_path = public as $$
  select l.warehouse_id from stock s
    join products p on p.org_id = s.org_id and p.id = s.product_id
    join locations l on l.org_id = s.org_id and l.id = s.location_id
    where s.org_id = my_org() and p.customer_id = my_customer()
  union select warehouse_id from orders where org_id = my_org() and customer_id = my_customer()
  union select warehouse_id from receipts where org_id = my_org() and customer_id = my_customer() $$;

-- Internal: never callable by users (Supabase grants execute on new functions to anon and authenticated).
revoke execute on function public.record_storage(uuid, date), public.record_storage_all() from public;
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function public.record_storage(uuid, date), public.record_storage_all() from %I', r);
    end if;
  end loop;
end $$;
grant execute on function public.record_storage_day(), public.my_warehouses() to authenticated;
grant select, insert, update, delete on service_rates to authenticated;
grant select on storage_days to authenticated;

alter table service_rates enable row level security;
alter table storage_days  enable row level security;

drop policy if exists "orders customer request" on orders;
drop policy if exists "orders customer edit" on orders;
drop policy if exists "order lines customer" on order_lines;
drop policy if exists "warehouses customer read" on warehouses;
drop policy if exists "service rates read" on service_rates;
drop policy if exists "service rates admin" on service_rates;
drop policy if exists "storage days read" on storage_days;
-- customer portal: customers request dispatches of their own goods and can change or cancel them until picking starts
create policy "orders customer request" on orders for insert
  with check (org_id = my_org() and customer_id = my_customer() and status = 'Open' and shipment_id is null and shipped_at is null);
create policy "orders customer edit" on orders for update
  using (org_id = my_org() and customer_id = my_customer() and status = 'Open')
  with check (org_id = my_org() and customer_id = my_customer() and status in ('Open', 'Cancelled') and shipment_id is null and shipped_at is null);
create policy "order lines customer" on order_lines for all
  using (org_id = my_org() and exists (select 1 from orders o where o.org_id = order_lines.org_id and o.id = order_lines.order_id and o.customer_id = my_customer() and o.status = 'Open'))
  with check (org_id = my_org()
    and exists (select 1 from orders o where o.org_id = order_lines.org_id and o.id = order_lines.order_id and o.customer_id = my_customer() and o.status = 'Open')
    and exists (select 1 from products p where p.org_id = order_lines.org_id and p.id = order_lines.product_id and p.customer_id = my_customer()));
create policy "warehouses customer read" on warehouses for select using (org_id = my_org() and id in (select my_warehouses()));

-- warehouse billing
create policy "service rates read" on service_rates for select using (org_id = my_org() and is_staff());
create policy "service rates admin" on service_rates for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());
create policy "storage days read" on storage_days for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));

-- Nightly storage snapshot at 23:50 Riyadh time, if pg_cron can be enabled (Supabase: yes). Otherwise the
-- portal records the day whenever staff open it.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('logix-storage-snapshot', '50 20 * * *', 'select public.record_storage_all()');
  end if;
exception when others then raise notice 'pg_cron not set up (%): storage is recorded when staff open the portal', sqlerrm;
end $$;
