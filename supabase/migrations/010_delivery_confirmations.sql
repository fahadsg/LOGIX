-- Delivery confirmations: each stop can get a private link (sent to the customer by WhatsApp) to confirm the
-- address and a time window, share a location, or move the delivery to another day.
-- For a database created from an older schema.sql (run after 001–009). Safe to run again.

alter table deliveries add column if not exists confirm_token text;
alter table deliveries add column if not exists confirm_status text;
alter table deliveries add column if not exists confirm_sent_at timestamptz;
alter table deliveries add column if not exists confirmed_at timestamptz;
alter table deliveries add column if not exists time_window text;
alter table deliveries add column if not exists location_lat numeric;
alter table deliveries add column if not exists location_lng numeric;
alter table deliveries add column if not exists customer_note text;
do $$ begin
  alter table deliveries add constraint deliveries_confirm_check check (
    (confirm_status is null or confirm_status in ('sent', 'confirmed', 'postponed'))
    and (time_window is null or time_window in ('morning', 'afternoon', 'evening', 'any'))
    and (confirm_token is null or length(confirm_token) >= 20)
    and (customer_note is null or length(customer_note) <= 300)
    and (location_lat is null or location_lat between -90 and 90) and (location_lng is null or location_lng between -180 and 180));
exception when duplicate_object then null; end $$;
create unique index if not exists deliveries_token_idx on deliveries(confirm_token) where confirm_token is not null;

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
