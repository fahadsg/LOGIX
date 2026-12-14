-- Shipline schema + Row Level Security.
-- Run in Supabase: SQL Editor → New query → paste → Run. Then run seed.sql.

create table if not exists customers (
  id text primary key,
  name text not null unique,
  contact_name text,
  email text,
  phone text,
  city text,
  payment_terms_days int not null default 30 check (payment_terms_days >= 0),
  created_at timestamptz not null default now()
);

create table if not exists drivers (
  id text primary key,
  name text not null,
  phone text,
  license text,
  rating numeric
);

create table if not exists vehicles (
  id text primary key,
  plate text not null,
  type text not null,
  capacity_kg int not null,
  base text,
  driver_id text references drivers(id) on delete set null,
  status text not null default 'Available' check (status in ('Available', 'On trip', 'Maintenance')),
  odometer_km int not null default 0,
  next_service_km int not null default 0
);

create table if not exists warehouses (
  id text primary key,
  name text not null,
  city text not null,
  capacity_pallets int not null,
  used_pallets int not null default 0,
  docks int not null default 0,
  manager text
);

create table if not exists shipments (
  id text primary key,
  customer_id text not null references customers(id),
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
  vehicle_id text references vehicles(id) on delete set null,
  events jsonb not null default '[]'
);
create index if not exists shipments_customer_idx on shipments(customer_id);

create table if not exists invoices (
  id text primary key,
  customer_id text not null references customers(id),
  shipment_ids text[] not null,
  line_amounts jsonb not null default '{}',
  issued_at timestamptz not null default now(),
  due_at timestamptz not null,
  status text not null default 'Unpaid' check (status in ('Unpaid', 'Paid')),
  paid_at timestamptz,
  subtotal numeric not null,
  vat numeric not null,
  total numeric not null
);
create index if not exists invoices_customer_idx on invoices(customer_id);

create table if not exists rate_cards (
  mode text primary key check (mode in ('Road', 'Air', 'Sea')),
  base_fee numeric not null check (base_fee >= 0),
  per_kg numeric not null check (per_kg >= 0)
);

-- One row per login. role decides access; customer users are tied to one customer.
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('admin', 'dispatcher', 'customer')),
  customer_id text references customers(id),
  check (role <> 'customer' or customer_id is not null)
);

-- Helpers (security definer so policies can read profiles without recursion)
create or replace function public.my_role() returns text
  language sql stable security definer set search_path = public
  as $$ select role from profiles where id = auth.uid() $$;
create or replace function public.my_customer() returns text
  language sql stable security definer set search_path = public
  as $$ select customer_id from profiles where id = auth.uid() $$;
create or replace function public.is_staff() returns boolean
  language sql stable security definer set search_path = public
  as $$ select coalesce(my_role() in ('admin', 'dispatcher'), false) $$;
create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public
  as $$ select coalesce(my_role() = 'admin', false) $$;

alter table customers  enable row level security;
alter table drivers    enable row level security;
alter table vehicles   enable row level security;
alter table warehouses enable row level security;
alter table shipments  enable row level security;
alter table invoices   enable row level security;
alter table rate_cards enable row level security;
alter table profiles   enable row level security;

-- profiles
drop policy if exists "read own profile" on profiles;
create policy "read own profile" on profiles for select using (id = auth.uid() or is_admin());
drop policy if exists "admin manages profiles" on profiles;
create policy "admin manages profiles" on profiles for all using (is_admin()) with check (is_admin());

-- customers: staff see all, a customer sees itself; admin edits
drop policy if exists "customers read" on customers;
create policy "customers read" on customers for select using (is_staff() or id = my_customer());
drop policy if exists "customers write" on customers;
create policy "customers write" on customers for all using (is_admin()) with check (is_admin());

-- fleet & warehouses: staff only; dispatchers may update vehicles (assignments, maintenance)
drop policy if exists "drivers read" on drivers;
create policy "drivers read" on drivers for select using (is_staff());
drop policy if exists "drivers write" on drivers;
create policy "drivers write" on drivers for all using (is_admin()) with check (is_admin());
drop policy if exists "vehicles read" on vehicles;
create policy "vehicles read" on vehicles for select using (is_staff());
drop policy if exists "vehicles update" on vehicles;
create policy "vehicles update" on vehicles for update using (is_staff()) with check (is_staff());
drop policy if exists "vehicles admin" on vehicles;
create policy "vehicles admin" on vehicles for insert with check (is_admin());
drop policy if exists "warehouses read" on warehouses;
create policy "warehouses read" on warehouses for select using (is_staff());
drop policy if exists "warehouses write" on warehouses;
create policy "warehouses write" on warehouses for all using (is_admin()) with check (is_admin());

-- shipments: staff full access; customers see their own, may book (Pending, no vehicle)
-- and edit only while still Pending
drop policy if exists "shipments read" on shipments;
create policy "shipments read" on shipments for select using (is_staff() or customer_id = my_customer());
drop policy if exists "shipments staff write" on shipments;
create policy "shipments staff write" on shipments for all using (is_staff()) with check (is_staff());
drop policy if exists "shipments customer book" on shipments;
create policy "shipments customer book" on shipments for insert
  with check (customer_id = my_customer() and status = 'Pending' and vehicle_id is null);
drop policy if exists "shipments customer edit" on shipments;
create policy "shipments customer edit" on shipments for update
  using (customer_id = my_customer() and status = 'Pending')
  with check (customer_id = my_customer() and status = 'Pending' and vehicle_id is null);

-- invoices: admin manages; customers read their own
drop policy if exists "invoices read" on invoices;
create policy "invoices read" on invoices for select using (is_admin() or customer_id = my_customer());
drop policy if exists "invoices write" on invoices;
create policy "invoices write" on invoices for all using (is_admin()) with check (is_admin());

-- rate card: everyone signed in reads (customers see prices), admin edits
drop policy if exists "rates read" on rate_cards;
create policy "rates read" on rate_cards for select using (auth.uid() is not null);
drop policy if exists "rates write" on rate_cards;
create policy "rates write" on rate_cards for all using (is_admin()) with check (is_admin());
