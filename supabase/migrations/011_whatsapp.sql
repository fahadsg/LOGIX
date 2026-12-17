-- Automatic WhatsApp confirmations (WhatsApp Business Cloud API through the Edge Functions in
-- supabase/functions): company settings and the message log. Run after 001–010. Safe to run again.

alter table organizations add column if not exists whatsapp_auto boolean not null default false;
alter table organizations add column if not exists whatsapp_send_time text not null default '18:00';
alter table organizations add column if not exists whatsapp_reminder_hours int not null default 3;
alter table organizations add column if not exists whatsapp_template text not null default 'delivery_confirm';
alter table organizations add column if not exists whatsapp_language text not null default 'ar';
do $$ begin
  alter table organizations add constraint organizations_whatsapp_check check (
    whatsapp_send_time ~ '^[0-2][0-9]:[0-5][0-9]$' and whatsapp_reminder_hours between 0 and 24
    and whatsapp_template ~ '^[a-z0-9_]{1,100}$' and whatsapp_language ~ '^[a-z]{2}(_[A-Z]{2})?$');
exception when duplicate_object then null; end $$;

-- One row per message sent to a customer, and per reply. Written only by the Edge Functions (service role);
-- staff can read it.
create table if not exists whatsapp_messages (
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
create index if not exists whatsapp_messages_delivery_idx on whatsapp_messages(org_id, delivery_id);
create index if not exists whatsapp_messages_phone_idx on whatsapp_messages(to_phone, created_at desc);
grant select on whatsapp_messages to authenticated;
alter table whatsapp_messages enable row level security;
drop policy if exists "whatsapp messages read" on whatsapp_messages;
create policy "whatsapp messages read" on whatsapp_messages for select using (org_id = my_org() and is_staff());
