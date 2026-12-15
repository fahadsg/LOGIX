-- Inventory (warehouse phase 1): products, storage locations, stock levels.
-- For a database created from an older schema.sql (run after 001 and 002). Safe to run again.
-- Supabase: SQL Editor → New query → paste → Run.

-- ───────────────────────── inventory: products (per customer), storage locations, stock levels
create table if not exists products (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  customer_id text not null,
  sku text not null,
  name text not null,
  unit text not null default 'Carton' check (unit in ('Piece', 'Carton', 'Pallet')),
  units_per_pallet int not null default 1 check (units_per_pallet >= 1),
  weight_kg numeric check (weight_kg >= 0),
  created_at timestamptz not null default now(),
  primary key (org_id, id),
  unique (org_id, customer_id, sku),
  foreign key (org_id, customer_id) references customers(org_id, id)
);

-- id is '<warehouse>/<code>', e.g. 'WH-RUH/A-01'. Deleting a warehouse removes its empty locations;
-- a location or product that still holds stock cannot be deleted (stock foreign keys).
create table if not exists locations (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  warehouse_id text not null,
  code text not null,
  capacity_pallets int not null default 1 check (capacity_pallets >= 1),
  primary key (org_id, id),
  unique (org_id, warehouse_id, code),
  foreign key (org_id, warehouse_id) references warehouses(org_id, id) on delete cascade
);

-- One row per product per location; id is '<product>@<location>'. Empty rows are deleted.
create table if not exists stock (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  product_id text not null,
  location_id text not null,
  quantity int not null check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (org_id, id),
  unique (org_id, product_id, location_id),
  foreign key (org_id, product_id) references products(org_id, id),
  foreign key (org_id, location_id) references locations(org_id, id)
);
create index if not exists stock_location_idx on stock(org_id, location_id);

alter table products    enable row level security;
alter table locations   enable row level security;
alter table stock       enable row level security;
grant select, insert, update, delete on products, locations, stock to authenticated;

-- inventory: staff run it; admins define locations; customers can read their own products and stock
drop policy if exists "products read" on products;
create policy "products read" on products for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
drop policy if exists "products staff" on products;
create policy "products staff" on products for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
drop policy if exists "locations read" on locations;
create policy "locations read" on locations for select using (org_id = my_org() and is_staff());
drop policy if exists "locations admin" on locations;
create policy "locations admin" on locations for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());
drop policy if exists "stock read" on stock;
create policy "stock read" on stock for select using (org_id = my_org() and (is_staff() or exists (
  select 1 from products p where p.org_id = stock.org_id and p.id = stock.product_id and p.customer_id = my_customer())));
drop policy if exists "stock staff" on stock;
create policy "stock staff" on stock for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());

-- Activity log covers inventory too.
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
      when 'products' then 'product' when 'locations' then 'location' when 'stock' then 'stock' else tg_table_name end,
    coalesce(r ->> 'id', r ->> 'mode'),
    tg_op,
    diff
  );
  return null;
end $$;

drop trigger if exists products_audit on products;
create trigger products_audit after insert or update or delete on products for each row execute function log_change();
drop trigger if exists locations_audit on locations;
create trigger locations_audit after insert or update or delete on locations for each row execute function log_change();
drop trigger if exists stock_audit on stock;
create trigger stock_audit after insert or update or delete on stock for each row execute function log_change();
