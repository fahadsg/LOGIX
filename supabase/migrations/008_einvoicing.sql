-- E-invoicing (ZATCA "Fatoora", phase 1): national address and CR number of the company and customers,
-- invoice currency, tax invoice type (standard / simplified), UUID and invoice counter, frozen seller and
-- buyer details, credit notes, and invoices that can no longer be changed or deleted once issued.
-- For a database created from an older schema.sql (run after 001–007). Safe to run again.

alter table organizations add column if not exists cr_number text;
alter table organizations add column if not exists building_number text;
alter table organizations add column if not exists district text;
alter table organizations add column if not exists postal_code text;
alter table organizations add column if not exists currency text not null default 'SAR';
do $$ begin
  alter table organizations add constraint organizations_currency_check check (currency in ('SAR', 'USD'));
exception when duplicate_object then null; end $$;

alter table customers add column if not exists vat_number text;
alter table customers add column if not exists address text;
alter table customers add column if not exists building_number text;
alter table customers add column if not exists district text;
alter table customers add column if not exists postal_code text;
alter table customers add column if not exists country text;

alter table invoices add column if not exists kind text not null default 'invoice';
alter table invoices add column if not exists original_id text;
alter table invoices add column if not exists reason text;
alter table invoices add column if not exists invoice_type text not null default 'simplified';
alter table invoices add column if not exists uuid uuid not null default gen_random_uuid();
alter table invoices add column if not exists icv int;
alter table invoices add column if not exists seller jsonb;
alter table invoices add column if not exists buyer jsonb;
alter table invoices add column if not exists currency text;
-- Invoices issued before this migration were in US dollars.
update invoices set currency = 'USD' where currency is null;
alter table invoices alter column currency set default 'SAR';
alter table invoices alter column currency set not null;
update invoices i set icv = x.n
  from (select org_id, id, row_number() over (partition by org_id order by issued_at, id) n from invoices) x
  where i.icv is null and i.org_id = x.org_id and i.id = x.id;
alter table invoices alter column icv set not null;

alter table invoices drop constraint if exists invoices_status_check;
do $$ begin
  alter table invoices add constraint invoices_status_check check (status in ('Unpaid', 'Paid', 'Credited', 'Issued'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table invoices add constraint invoices_kind_check check (
    kind in ('invoice', 'credit')
    and (kind = 'credit') = (original_id is not null)
    and (kind = 'credit') = (status = 'Issued')
    and (kind = 'invoice' or coalesce(reason, '') <> ''));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table invoices add constraint invoices_type_check check (invoice_type in ('standard', 'simplified'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table invoices add constraint invoices_currency_check check (currency in ('SAR', 'USD'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table invoices add constraint invoices_original_fk foreign key (org_id, original_id) references invoices(org_id, id);
exception when duplicate_object then null; end $$;
create unique index if not exists invoices_icv_idx on invoices(org_id, icv);
create unique index if not exists invoices_uuid_idx on invoices(org_id, uuid);
create unique index if not exists invoices_credit_idx on invoices(org_id, original_id) where kind = 'credit';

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
drop trigger if exists invoices_lock on invoices;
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
grant execute on function public.credit_invoice(text, text, uuid, int, timestamptz, text) to authenticated;
