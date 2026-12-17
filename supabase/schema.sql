-- Shipline schema: multi-tenant (one organization per company), Row Level Security,
-- activity log trigger, and sign-up functions.
-- Run in Supabase: SQL Editor → New query → paste → Run. Then (optional) run seed.sql.
-- Fresh project only. To start over:  drop schema public cascade; create schema public;
--   grant usage on schema public to anon, authenticated, service_role;
--   grant all on schema public to postgres, service_role;

-- ───────────────────────── tenants & people
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  address text,
  city text,
  country text,
  vat_number text,
  cr_number text,
  building_number text,
  district text,
  postal_code text,
  currency text not null default 'SAR' check (currency in ('SAR', 'USD')),
  -- last-mile delivery: wait before a second visit, driver shift, visits per day, shift start
  delivery_retry_minutes int not null default 120,
  delivery_shift_minutes int not null default 480,
  delivery_max_attempts int not null default 2,
  delivery_start_time text not null default '08:00',
  -- automatic WhatsApp confirmations (Edge Function whatsapp-send): on/off, evening send time, reminder, template
  whatsapp_auto boolean not null default false,
  whatsapp_send_time text not null default '18:00',
  whatsapp_reminder_hours int not null default 3,
  whatsapp_template text not null default 'delivery_confirm',
  whatsapp_language text not null default 'ar',
  email text,
  phone text,
  created_at timestamptz not null default now(),
  constraint organizations_delivery_check check (
    delivery_retry_minutes between 15 and 720 and delivery_shift_minutes between 60 and 960
    and delivery_max_attempts between 1 and 3 and delivery_start_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  constraint organizations_whatsapp_check check (
    whatsapp_send_time ~ '^[0-2][0-9]:[0-5][0-9]$' and whatsapp_reminder_hours between 0 and 24
    and whatsapp_template ~ '^[a-z0-9_]{1,100}$' and whatsapp_language ~ '^[a-z]{2}(_[A-Z]{2})?$')
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  email text,
  full_name text not null,
  role text not null check (role in ('admin', 'dispatcher', 'customer')),
  customer_id text,
  check (role <> 'customer' or customer_id is not null)
);
create index profiles_org_idx on profiles(org_id);

-- Helpers used by every policy. security definer: they read profiles without RLS recursion.
create function public.my_org() returns uuid
  language sql stable security definer set search_path = public
  as $$ select org_id from profiles where id = auth.uid() $$;
create function public.my_role() returns text
  language sql stable security definer set search_path = public
  as $$ select role from profiles where id = auth.uid() $$;
create function public.my_customer() returns text
  language sql stable security definer set search_path = public
  as $$ select customer_id from profiles where id = auth.uid() $$;
create function public.is_staff() returns boolean
  language sql stable security definer set search_path = public
  as $$ select coalesce(my_role() in ('admin', 'dispatcher'), false) $$;
create function public.is_admin() returns boolean
  language sql stable security definer set search_path = public
  as $$ select coalesce(my_role() = 'admin', false) $$;

-- ───────────────────────── business tables (all keyed by org_id + id)
create table customers (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  name text not null,
  contact_name text,
  email text,
  phone text,
  city text,
  payment_terms_days int not null default 30 check (payment_terms_days >= 0),
  -- tax details for standard (B2B) tax invoices
  vat_number text,
  address text,
  building_number text,
  district text,
  postal_code text,
  country text,
  created_at timestamptz not null default now(),
  primary key (org_id, id),
  unique (org_id, name)
);
alter table profiles add foreign key (org_id, customer_id) references customers(org_id, id);

create table drivers (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  name text not null,
  phone text,
  license text,
  rating numeric,
  primary key (org_id, id)
);

create table vehicles (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  plate text not null,
  type text not null,
  capacity_kg int not null,
  base text,
  driver_id text,
  status text not null default 'Available' check (status in ('Available', 'On trip', 'Maintenance')),
  odometer_km int not null default 0,
  next_service_km int not null default 0,
  primary key (org_id, id),
  foreign key (org_id, driver_id) references drivers(org_id, id) on delete set null (driver_id)
);

create table warehouses (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  name text not null,
  city text not null,
  capacity_pallets int not null,
  used_pallets int not null default 0,
  docks int not null default 0,
  manager text,
  primary key (org_id, id)
);

-- ───────────────────────── inventory: products (per customer), storage locations, stock levels
create table products (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  customer_id text not null,
  sku text not null,
  name text not null,
  unit text not null default 'Carton' check (unit in ('Piece', 'Carton', 'Pallet')),
  units_per_pallet int not null default 1 check (units_per_pallet >= 1),
  weight_kg numeric check (weight_kg >= 0),
  barcode text,                         -- EAN/UPC printed on the goods; scanning finds the product
  reorder_level int check (reorder_level >= 0),  -- alert when total stock falls to this
  track_lots boolean not null default false,     -- stock kept by lot with an expiry date; picked first-expiry-first-out
  created_at timestamptz not null default now(),
  primary key (org_id, id),
  unique (org_id, customer_id, sku),
  foreign key (org_id, customer_id) references customers(org_id, id)
);
create unique index products_barcode_idx on products(org_id, barcode) where barcode is not null;

-- id is '<warehouse>/<code>', e.g. 'WH-RUH/A-01'. Deleting a warehouse removes its empty locations;
-- a location or product that still holds stock cannot be deleted (stock foreign keys).
create table locations (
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
create table stock (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  product_id text not null,
  location_id text not null,
  lot text check (lot <> ''),
  expires_on date,
  quantity int not null check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (org_id, id),                -- id = stock_key(product, location, lot)
  foreign key (org_id, product_id) references products(org_id, id),
  foreign key (org_id, location_id) references locations(org_id, id)
);
create index stock_location_idx on stock(org_id, location_id);

create table shipments (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  customer_id text not null,
  customer text not null,              -- denormalized display name
  origin text not null,
  destination text not null,
  status text not null default 'Pending'
    check (status in ('Pending', 'Picked up', 'In transit', 'Out for delivery', 'Delivered', 'Delayed')),
  carrier text,
  mode text not null check (mode in ('Road', 'Air', 'Sea')),
  weight_kg numeric not null check (weight_kg > 0),
  pieces int not null default 1 check (pieces >= 1),
  value_usd numeric not null default 0,
  created_at timestamptz not null default now(),
  eta timestamptz,
  vehicle_id text,
  events jsonb not null default '[]',
  primary key (org_id, id),
  foreign key (org_id, customer_id) references customers(org_id, id),
  foreign key (org_id, vehicle_id) references vehicles(org_id, id) on delete set null (vehicle_id)
);
create index shipments_customer_idx on shipments(org_id, customer_id);

-- ───────────────────────── receiving: inbound notices (ASN) and their lines
create table receipts (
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
create table receipt_lines (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  receipt_id text not null,
  product_id text not null,
  expected_qty int not null default 0 check (expected_qty >= 0),
  received_qty int not null default 0 check (received_qty >= 0),
  damaged_qty int not null default 0 check (damaged_qty >= 0 and damaged_qty <= received_qty),
  location_id text,
  lot text check (lot <> ''),
  expires_on date,
  primary key (org_id, id),
  foreign key (org_id, receipt_id) references receipts(org_id, id) on delete cascade,
  foreign key (org_id, product_id) references products(org_id, id),
  foreign key (org_id, location_id) references locations(org_id, id) on delete set null (location_id)
);
create index receipt_lines_receipt_idx on receipt_lines(org_id, receipt_id);

-- ───────────────────────── dispatch: release orders, their lines and pick allocations
create table orders (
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

create table order_lines (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,                     -- '<order>/<n>'
  order_id text not null,
  product_id text not null,
  quantity int not null check (quantity >= 1),
  primary key (org_id, id),
  foreign key (org_id, order_id) references orders(org_id, id) on delete cascade,
  foreign key (org_id, product_id) references products(org_id, id)
);
create index order_lines_order_idx on order_lines(org_id, order_id);

-- Quantity reserved for a line at a location while the order is being picked. id: '<line>@<location>'.
create table picks (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  line_id text not null,
  location_id text not null,
  lot text,
  quantity int not null check (quantity >= 1),
  picked_qty int not null default 0 check (picked_qty >= 0 and picked_qty <= quantity),
  primary key (org_id, id),
  foreign key (org_id, line_id) references order_lines(org_id, id) on delete cascade,
  foreign key (org_id, location_id) references locations(org_id, id)
);
create index picks_location_idx on picks(org_id, location_id);

-- ───────────────────────── warehouse billing: service rates and daily storage
-- storage: per pallet per day · inbound: per pallet received · outbound: per pallet shipped
create table service_rates (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  code text not null check (code in ('storage', 'inbound', 'outbound')),
  rate numeric not null check (rate >= 0),
  primary key (org_id, code)
);

-- Pallets each customer held on a day (the day's peak). id: '<day>/<customer>'.
create table storage_days (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  day date not null,
  customer_id text not null,
  pallets int not null check (pallets >= 0),
  primary key (org_id, id),
  unique (org_id, day, customer_id),
  foreign key (org_id, customer_id) references customers(org_id, id) on delete cascade
);

-- ───────────────────────── operations: stock movement ledger and cycle counts
-- Every change to stock, with why (receipt, shipment, move, adjust, count) and the document it came from.
-- Append-only. Product and location are kept as text so history survives deletions.
create table movements (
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
create index movements_product_idx on movements(org_id, product_id, at);

-- A count of part of a warehouse (all of it, or the locations whose code starts with `zone`).
create table counts (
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
create table count_lines (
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
create unique index count_lines_item_idx on count_lines(org_id, count_id, location_id, product_id, coalesce(lot, ''));

-- A district of a city, with its approximate centre and how hard it usually is to reach the door.
create table districts (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  city text not null,
  name text not null,
  name_ar text,
  lat numeric not null,
  lng numeric not null,
  access text not null default 'normal' check (access in ('easy', 'normal', 'hard')),
  primary key (org_id, id)
);

-- One delivery to a door: a shipment arriving in the city, or a parcel (reference). Each visit is kept in
-- attempts ([{ at, result: delivered | no_answer, driverId }]); after no answer the stop waits until
-- next_attempt_at for a second visit the same day, or moves to the next day.
create table deliveries (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  shipment_id text,
  reference text,
  customer_id text not null,
  city text not null,
  district_id text,
  address text,
  recipient text,
  phone text,
  day date,
  driver_id text,
  seq int,
  status text not null default 'Pending' check (status in ('Pending', 'Assigned', 'NoAnswer', 'Delivered', 'Cancelled')),
  attempts jsonb not null default '[]',
  next_attempt_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  -- confirmation by the customer (private link sent by WhatsApp)
  confirm_token text,
  confirm_status text,
  confirm_sent_at timestamptz,
  confirmed_at timestamptz,
  time_window text,
  location_lat numeric,
  location_lng numeric,
  customer_note text,
  constraint deliveries_confirm_check check (
    (confirm_status is null or confirm_status in ('sent', 'confirmed', 'postponed'))
    and (time_window is null or time_window in ('morning', 'afternoon', 'evening', 'any'))
    and (confirm_token is null or length(confirm_token) >= 20)
    and (customer_note is null or length(customer_note) <= 300)
    and (location_lat is null or location_lat between -90 and 90) and (location_lng is null or location_lng between -180 and 180)),
  primary key (org_id, id),
  foreign key (org_id, customer_id) references customers(org_id, id),
  foreign key (org_id, shipment_id) references shipments(org_id, id) on delete set null (shipment_id),
  foreign key (org_id, district_id) references districts(org_id, id) on delete set null (district_id),
  foreign key (org_id, driver_id) references drivers(org_id, id) on delete set null (driver_id),
  check (status not in ('Assigned', 'NoAnswer') or (driver_id is not null and day is not null))
);
create index deliveries_day_idx on deliveries(org_id, city, day);
create index deliveries_shipment_idx on deliveries(org_id, shipment_id);
create index deliveries_customer_idx on deliveries(org_id, customer_id);
create unique index deliveries_token_idx on deliveries(confirm_token) where confirm_token is not null;

-- WhatsApp messages sent to customers, and their replies. Written only by the Edge Functions (service role).
create table whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  delivery_id text not null,
  kind text not null check (kind in ('confirm', 'reminder', 'reply')),
  to_phone text,
  wa_id text unique,
  status text not null check (status in ('sent', 'delivered', 'read', 'failed', 'received')),
  error text,
  body text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index whatsapp_messages_delivery_idx on whatsapp_messages(org_id, delivery_id);
create index whatsapp_messages_phone_idx on whatsapp_messages(to_phone, created_at desc);


create table invoices (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  id text not null,
  customer_id text not null,
  shipment_ids text[] not null,
  line_amounts jsonb not null default '{}',
  issued_at timestamptz not null default now(),
  due_at timestamptz not null,
  status text not null default 'Unpaid' constraint invoices_status_check check (status in ('Unpaid', 'Paid', 'Credited', 'Issued')),
  paid_at timestamptz,
  subtotal numeric not null,
  vat numeric not null,
  total numeric not null,
  -- warehouse services: storage for the days in the period, handling for receipts and orders (ids in each line's refs)
  period_from date,
  period_to date,
  service_lines jsonb not null default '[]',
  -- e-invoicing (ZATCA): a credit note cancels the invoice in original_id; seller and buyer are frozen at issue
  kind text not null default 'invoice',
  original_id text,
  reason text,
  invoice_type text not null default 'simplified' constraint invoices_type_check check (invoice_type in ('standard', 'simplified')),
  currency text not null default 'SAR' constraint invoices_currency_check check (currency in ('SAR', 'USD')),
  uuid uuid not null default gen_random_uuid(),
  icv int not null, -- invoice counter, one sequence per organization (set by the invoices_lock trigger when left out)
  seller jsonb,
  buyer jsonb,
  primary key (org_id, id),
  foreign key (org_id, customer_id) references customers(org_id, id),
  constraint invoices_original_fk foreign key (org_id, original_id) references invoices(org_id, id),
  constraint invoices_kind_check check (
    kind in ('invoice', 'credit')
    and (kind = 'credit') = (original_id is not null)
    and (kind = 'credit') = (status = 'Issued')
    and (kind = 'invoice' or coalesce(reason, '') <> ''))
);
create index invoices_customer_idx on invoices(org_id, customer_id);
create unique index invoices_icv_idx on invoices(org_id, icv);
create unique index invoices_uuid_idx on invoices(org_id, uuid);
create unique index invoices_credit_idx on invoices(org_id, original_id) where kind = 'credit';

create table rate_cards (
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  mode text not null check (mode in ('Road', 'Air', 'Sea')),
  base_fee numeric not null check (base_fee >= 0),
  per_kg numeric not null check (per_kg >= 0),
  primary key (org_id, mode)
);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default my_org() references organizations(id) on delete cascade,
  email text not null check (email = lower(email)),
  role text not null check (role in ('admin', 'dispatcher', 'customer')),
  customer_id text,
  created_at timestamptz not null default now(),
  unique (org_id, email),
  check (role <> 'customer' or customer_id is not null),
  foreign key (org_id, customer_id) references customers(org_id, id) on delete cascade
);

create table audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations(id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_name text,
  entity text not null,
  entity_id text,
  action text not null,
  changes jsonb
);
create index audit_log_org_at_idx on audit_log(org_id, at desc);

-- ───────────────────────── activity log trigger
create function public.log_change() returns trigger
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

do $$ declare t text; begin
  foreach t in array array['shipments', 'vehicles', 'drivers', 'warehouses', 'products', 'locations', 'stock', 'receipts', 'orders', 'counts', 'customers', 'invoices', 'rate_cards', 'service_rates', 'profiles', 'organizations', 'invitations'] loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function log_change()', t || '_audit', t);
  end loop;
end $$;

-- ───────────────────────── sign-up: create a company, or join by invitation
create function public.create_organization(org_name text, full_name text) returns uuid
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

-- Only for a confirmed email, so nobody can claim an invite by signing up with someone else's address.
create function public.accept_invitation() returns profiles
  language plpgsql security definer set search_path = public as $$
declare inv invitations; p profiles; em text;
begin
  select email into em from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if em is null or exists (select 1 from profiles where id = auth.uid()) then return null; end if;
  select * into inv from invitations where email = lower(em) order by created_at limit 1;
  if not found then return null; end if;
  insert into profiles (id, org_id, email, full_name, role, customer_id)
    values (auth.uid(), inv.org_id, lower(em), split_part(em, '@', 1), inv.role, inv.customer_id)
    returning * into p;
  delete from invitations where id = inv.id;
  return p;
end $$;

-- Stock row id: '<product>@<location>', plus '#<lot>' for lot-tracked stock.
create function public.stock_key(product text, location text, lot text) returns text
  language sql immutable as $$ select product || '@' || location || coalesce('#' || lot, '') $$;

-- Completes a receipt in one transaction: good quantities go into stock at their put-away
-- location (by lot, with expiry, for lot-tracked products), and the receipt closes.
create function public.complete_receipt(receipt text) returns void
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
create function public.ship_order(p_order text, p_shipment text, p_events jsonb, p_eta timestamptz) returns text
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
-- ───────────────────────── delivery confirmations (public link, no sign-in)
-- What the link shows: only this stop, and only what the recipient needs. No sign-in (anon may call it).
create or replace function public.delivery_by_token(p_token text) returns jsonb
  language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', d.id, 'reference', coalesce(d.shipment_id, d.reference), 'recipient', d.recipient, 'address', d.address,
    'city', d.city, 'district', ds.name, 'districtAr', ds.name_ar, 'day', d.day, 'status', d.status,
    'confirmStatus', d.confirm_status, 'timeWindow', d.time_window, 'note', d.customer_note, 'hasLocation', d.location_lat is not null,
    'company', coalesce(o.legal_name, o.name), 'store', c.name, 'startTime', o.delivery_start_time, 'shiftMinutes', o.delivery_shift_minutes)
  from deliveries d
  join organizations o on o.id = d.org_id
  join customers c on c.org_id = d.org_id and c.id = d.customer_id
  left join districts ds on ds.org_id = d.org_id and ds.id = d.district_id
  where length(p_token) >= 20 and d.confirm_token = p_token and d.created_at > now() - interval '60 days'
$$;

create or replace function public.confirm_delivery(p_token text, p_address text, p_lat numeric, p_lng numeric, p_window text, p_note text)
  returns void language plpgsql security definer set search_path = public as $$
begin
  if p_window is null or p_window not in ('morning', 'afternoon', 'evening', 'any') then raise exception 'Choose a delivery time'; end if;
  if length(coalesce(p_note, '')) > 300 or length(coalesce(p_address, '')) > 300 then raise exception 'The note is too long'; end if;
  update deliveries set
    address = coalesce(nullif(btrim(p_address), ''), address),
    location_lat = coalesce(p_lat, location_lat), location_lng = coalesce(p_lng, location_lng),
    time_window = p_window, customer_note = nullif(btrim(coalesce(p_note, '')), ''),
    confirm_status = 'confirmed', confirmed_at = now()
  where length(p_token) >= 20 and confirm_token = p_token and status in ('Pending', 'Assigned', 'NoAnswer')
    and created_at > now() - interval '60 days';
  if not found then raise exception 'This link is no longer valid'; end if;
end $$;

-- Not at home that day: deliver on another day, tomorrow up to two weeks ahead (Riyadh time).
create or replace function public.postpone_delivery(p_token text, p_day date)
  returns void language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  if p_day is null or p_day <= today or p_day > today + 14 then raise exception 'Choose a day in the next two weeks'; end if;
  update deliveries set day = p_day, status = 'Pending', driver_id = null, seq = null, next_attempt_at = null,
    confirm_status = 'postponed', confirmed_at = now()
  where length(p_token) >= 20 and confirm_token = p_token and status in ('Pending', 'Assigned', 'NoAnswer')
    and created_at > now() - interval '60 days';
  if not found then raise exception 'This link is no longer valid'; end if;
end $$;

grant execute on function public.delivery_by_token(text), public.confirm_delivery(text, text, numeric, numeric, text, text),
  public.postpone_delivery(text, date) to anon, authenticated;

-- ───────────────────────── e-invoicing (ZATCA)
-- Issued invoices are final (ZATCA): only payment status changes. Corrections go through credit_invoice().
create or replace function public.invoices_lock() returns trigger
  language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.kind = 'credit' and current_setting('logix.crediting', true) is distinct from 'on' then
      raise exception 'Credit notes are issued with credit_invoice()';
    end if;
    if new.icv is null then
      perform pg_advisory_xact_lock(hashtext('invoices_icv:' || new.org_id::text));
      new.icv := (select coalesce(max(icv), 0) + 1 from invoices where org_id = new.org_id);
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if; -- the whole organization is being removed
    raise exception 'Issued invoices cannot be deleted; issue a credit note instead';
  end if;
  if (new.org_id, new.id, new.customer_id, new.shipment_ids, new.line_amounts, new.issued_at, new.due_at, new.subtotal, new.vat,
      new.total, new.period_from, new.period_to, new.service_lines, new.kind, new.original_id, new.reason, new.invoice_type,
      new.currency, new.uuid, new.icv, new.seller, new.buyer)
    is distinct from
     (old.org_id, old.id, old.customer_id, old.shipment_ids, old.line_amounts, old.issued_at, old.due_at, old.subtotal, old.vat,
      old.total, old.period_from, old.period_to, old.service_lines, old.kind, old.original_id, old.reason, old.invoice_type,
      old.currency, old.uuid, old.icv, old.seller, old.buyer) then
    raise exception 'Issued invoices cannot be changed; issue a credit note instead';
  end if;
  if new.status is distinct from old.status then
    if old.kind = 'credit' or old.status = 'Credited' then raise exception 'Invoice % is closed', old.id; end if;
    if new.status = 'Credited' and current_setting('logix.crediting', true) is distinct from 'on' then
      raise exception 'Invoices are cancelled with credit_invoice()';
    end if;
  end if;
  return new;
end $$;
create trigger invoices_lock before insert or update or delete on invoices
  for each row execute function invoices_lock();

-- Cancels an unpaid invoice in full with a credit note; its shipments and services can be invoiced again.
-- The client chooses the id, UUID and counter (it shows them straight away); the indexes keep them unique.
create or replace function public.credit_invoice(p_invoice text, p_id text, p_uuid uuid, p_icv int, p_issued_at timestamptz, p_reason text)
  returns void language plpgsql set search_path = public as $$
declare inv invoices;
begin
  if not is_admin() then raise exception 'Only admins can issue credit notes'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  if abs(extract(epoch from p_issued_at - now())) > 300 then raise exception 'The issue time must be now'; end if;
  select * into inv from invoices where org_id = my_org() and id = p_invoice for update;
  if not found then raise exception 'Invoice % not found', p_invoice; end if;
  if inv.kind <> 'invoice' or inv.status <> 'Unpaid' then raise exception 'Only unpaid invoices can be credited'; end if;
  perform set_config('logix.crediting', 'on', true);
  insert into invoices (org_id, id, customer_id, shipment_ids, line_amounts, issued_at, due_at, status, subtotal, vat, total,
    period_from, period_to, service_lines, kind, original_id, reason, invoice_type, currency, uuid, icv, seller, buyer)
  values (inv.org_id, p_id, inv.customer_id, inv.shipment_ids, inv.line_amounts, p_issued_at, p_issued_at, 'Issued', inv.subtotal, inv.vat, inv.total,
    inv.period_from, inv.period_to, inv.service_lines, 'credit', inv.id, p_reason, inv.invoice_type, inv.currency, p_uuid, p_icv, inv.seller, inv.buyer);
  update invoices set status = 'Credited' where org_id = inv.org_id and id = inv.id;
  perform set_config('logix.crediting', 'off', true);
end $$;

create function public.complete_count(p_count text) returns int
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

-- Records the pallets each customer holds today (keeps the day's peak). Billing charges storage per pallet-day.
-- Days are counted in Riyadh time. Runs nightly through pg_cron when available, and whenever staff open the portal.
create function public.record_storage(p_org uuid, p_day date) returns int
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

create function public.record_storage_day() returns int
  language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can record storage'; end if;
  return record_storage(my_org(), (now() at time zone 'Asia/Riyadh')::date);
end $$;

create function public.record_storage_all() returns int
  language sql security definer set search_path = public as $$
  select coalesce(sum(record_storage(id, (now() at time zone 'Asia/Riyadh')::date)), 0)::int from organizations $$;

-- Warehouses a customer may see: where their goods, orders or receipts are.
create function public.my_warehouses() returns setof text
  language sql stable security definer set search_path = public as $$
  select l.warehouse_id from stock s
    join products p on p.org_id = s.org_id and p.id = s.product_id
    join locations l on l.org_id = s.org_id and l.id = s.location_id
    where s.org_id = my_org() and p.customer_id = my_customer()
  union select warehouse_id from orders where org_id = my_org() and customer_id = my_customer()
  union select warehouse_id from receipts where org_id = my_org() and customer_id = my_customer() $$;

revoke execute on function public.log_change() from public;
grant execute on function public.create_organization(text, text), public.accept_invitation(), public.complete_receipt(text),
  public.ship_order(text, text, jsonb, timestamptz), public.complete_count(text), public.stock_key(text, text, text),
  public.credit_invoice(text, text, uuid, int, timestamptz, text) to authenticated;

-- ───────────────────────── table privileges (newer Supabase projects grant none by default)
-- Signed-in users get table access; RLS below decides which rows. anon gets nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  organizations, profiles, customers, drivers, vehicles, warehouses,
  shipments, invoices, rate_cards, invitations, products, locations, stock, receipts, receipt_lines, orders, order_lines, picks to authenticated;
grant select on audit_log to authenticated;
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
grant select, insert on movements to authenticated;
grant select, insert, update, delete on counts, count_lines to authenticated;
grant select, insert, update, delete on districts, deliveries to authenticated;
grant select on whatsapp_messages to authenticated;
grant execute on function public.my_org(), public.my_role(), public.my_customer(),
  public.is_staff(), public.is_admin() to authenticated;

-- ───────────────────────── Row Level Security: everything is scoped to the caller's organization
alter table organizations enable row level security;
alter table profiles      enable row level security;
alter table customers     enable row level security;
alter table drivers       enable row level security;
alter table vehicles      enable row level security;
alter table warehouses    enable row level security;
alter table shipments     enable row level security;
alter table invoices      enable row level security;
alter table rate_cards    enable row level security;
alter table invitations   enable row level security;
alter table audit_log     enable row level security;
alter table products    enable row level security;
alter table locations   enable row level security;
alter table stock       enable row level security;
alter table receipts      enable row level security;
alter table receipt_lines enable row level security;
alter table orders        enable row level security;
alter table order_lines   enable row level security;
alter table picks         enable row level security;
alter table service_rates enable row level security;
alter table storage_days  enable row level security;
alter table movements     enable row level security;
alter table counts        enable row level security;
alter table count_lines   enable row level security;
alter table districts     enable row level security;
alter table deliveries    enable row level security;
alter table whatsapp_messages enable row level security;

create policy "org read" on organizations for select using (id = my_org());
create policy "org admin update" on organizations for update using (id = my_org() and is_admin()) with check (id = my_org());

-- Members: you see yourself; admins see and manage their org (but not their own role).
create policy "profiles read" on profiles for select using (id = auth.uid() or (org_id = my_org() and is_admin()));
create policy "profiles admin update" on profiles for update
  using (org_id = my_org() and is_admin() and id <> auth.uid())
  with check (org_id = my_org());

create policy "customers read" on customers for select using (org_id = my_org() and (is_staff() or id = my_customer()));
create policy "customers admin" on customers for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());

create policy "drivers read" on drivers for select using (org_id = my_org() and is_staff());
create policy "drivers admin" on drivers for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());
create policy "vehicles read" on vehicles for select using (org_id = my_org() and is_staff());
create policy "vehicles staff update" on vehicles for update using (org_id = my_org() and is_staff()) with check (org_id = my_org());
create policy "vehicles admin insert" on vehicles for insert with check (org_id = my_org() and is_admin());
create policy "vehicles admin delete" on vehicles for delete using (org_id = my_org() and is_admin());
create policy "warehouses read" on warehouses for select using (org_id = my_org() and is_staff());
create policy "warehouses admin" on warehouses for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());

-- Shipments: staff full access; customers see their own, book (Pending, no vehicle), edit while Pending.
create policy "shipments read" on shipments for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
create policy "shipments staff" on shipments for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "shipments customer book" on shipments for insert
  with check (org_id = my_org() and customer_id = my_customer() and status = 'Pending' and vehicle_id is null);
create policy "shipments customer edit" on shipments for update
  using (org_id = my_org() and customer_id = my_customer() and status = 'Pending')
  with check (org_id = my_org() and customer_id = my_customer() and status = 'Pending' and vehicle_id is null);

create policy "invoices read" on invoices for select using (org_id = my_org() and (is_admin() or customer_id = my_customer()));
create policy "invoices admin" on invoices for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());

create policy "rates read" on rate_cards for select using (org_id = my_org());
create policy "rates admin" on rate_cards for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());

create policy "invitations admin" on invitations for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());

create policy "audit admin read" on audit_log for select using (org_id = my_org() and is_admin());

-- inventory: staff run it; admins define locations; customers can read their own products and stock
create policy "products read" on products for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
create policy "products staff" on products for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "locations read" on locations for select using (org_id = my_org() and is_staff());
create policy "locations admin" on locations for all using (org_id = my_org() and is_admin()) with check (org_id = my_org() and is_admin());
create policy "stock read" on stock for select using (org_id = my_org() and (is_staff() or exists (
  select 1 from products p where p.org_id = stock.org_id and p.id = stock.product_id and p.customer_id = my_customer())));
create policy "stock staff" on stock for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());

-- receiving: staff run it; customers can read their own receipts (customer portal comes later)
create policy "receipts read" on receipts for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
create policy "receipts staff" on receipts for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "receipt lines read" on receipt_lines for select using (org_id = my_org() and (is_staff() or exists (
  select 1 from receipts r where r.org_id = receipt_lines.org_id and r.id = receipt_lines.receipt_id and r.customer_id = my_customer())));
create policy "receipt lines staff" on receipt_lines for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());

-- dispatch: staff run it; customers read their own orders (and request them, below)
create policy "orders read" on orders for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
create policy "orders staff" on orders for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "order lines read" on order_lines for select using (org_id = my_org() and (is_staff() or exists (
  select 1 from orders o where o.org_id = order_lines.org_id and o.id = order_lines.order_id and o.customer_id = my_customer())));
create policy "order lines staff" on order_lines for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "picks staff" on picks for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());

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

-- operations: staff record movements (never change them); customers read the history of their goods
create policy "movements read" on movements for select using (org_id = my_org() and (is_staff() or exists (
  select 1 from products p where p.org_id = movements.org_id and p.id = movements.product_id and p.customer_id = my_customer())));
create policy "movements staff insert" on movements for insert with check (org_id = my_org() and is_staff());
create policy "counts staff" on counts for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "districts read" on districts for select using (org_id = my_org());
create policy "districts staff" on districts for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "deliveries read" on deliveries for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
create policy "deliveries staff" on deliveries for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "whatsapp messages read" on whatsapp_messages for select using (org_id = my_org() and is_staff());
create policy "count lines staff" on count_lines for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());

-- Nightly storage snapshot at 23:50 Riyadh time, if pg_cron can be enabled (Supabase: yes). Otherwise the
-- portal records the day whenever staff open it.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('logix-storage-snapshot', '50 20 * * *', 'select public.record_storage_all()');
  end if;
exception when others then raise notice 'pg_cron not set up (%): storage is recorded when staff open the portal', sqlerrm;
end $$;
