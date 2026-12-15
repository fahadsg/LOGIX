-- Last-mile delivery (Riyadh, Jeddah, Dammam): districts with how easy they are to reach, delivery stops
-- with every visit at the door, and the settings for same-day second visits.
-- For a database created from an older schema.sql (run after 001–008). Safe to run again.

alter table organizations add column if not exists delivery_retry_minutes int not null default 120;
alter table organizations add column if not exists delivery_shift_minutes int not null default 480;
alter table organizations add column if not exists delivery_max_attempts int not null default 2;
alter table organizations add column if not exists delivery_start_time text not null default '08:00';
do $$ begin
  alter table organizations add constraint organizations_delivery_check check (
    delivery_retry_minutes between 15 and 720 and delivery_shift_minutes between 60 and 960
    and delivery_max_attempts between 1 and 3 and delivery_start_time ~ '^[0-2][0-9]:[0-5][0-9]$');
exception when duplicate_object then null; end $$;

-- A district of a city, with its approximate centre and how hard it usually is to reach the door.
create table if not exists districts (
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
create table if not exists deliveries (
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
  primary key (org_id, id),
  foreign key (org_id, customer_id) references customers(org_id, id),
  foreign key (org_id, shipment_id) references shipments(org_id, id) on delete set null (shipment_id),
  foreign key (org_id, district_id) references districts(org_id, id) on delete set null (district_id),
  foreign key (org_id, driver_id) references drivers(org_id, id) on delete set null (driver_id),
  check (status not in ('Assigned', 'NoAnswer') or (driver_id is not null and day is not null))
);
create index if not exists deliveries_day_idx on deliveries(org_id, city, day);
create index if not exists deliveries_shipment_idx on deliveries(org_id, shipment_id);
create index if not exists deliveries_customer_idx on deliveries(org_id, customer_id);

grant select, insert, update, delete on districts, deliveries to authenticated;
alter table districts enable row level security;
alter table deliveries enable row level security;
drop policy if exists "districts read" on districts;
drop policy if exists "districts staff" on districts;
drop policy if exists "deliveries read" on deliveries;
drop policy if exists "deliveries staff" on deliveries;
create policy "districts read" on districts for select using (org_id = my_org());
create policy "districts staff" on districts for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
create policy "deliveries read" on deliveries for select using (org_id = my_org() and (is_staff() or customer_id = my_customer()));
create policy "deliveries staff" on deliveries for all using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());
