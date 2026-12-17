-- Runs the automatic WhatsApp sending every 15 minutes (Edge Function whatsapp-send).
-- Needs the pg_cron and pg_net extensions (Database → Extensions). Paste into SQL Editor and Run. Safe to run again.
-- Replace YOUR-PROJECT if your project address is not uqbehyltueygiwmrwjvb.supabase.co.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- A random secret the job sends in the x-cron-secret header; the same value goes into the function's
-- secrets as CRON_SECRET (the query at the end shows it).
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'whatsapp_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'whatsapp_cron_secret');
  end if;
end $$;

select cron.unschedule('whatsapp-confirmations') where exists (select 1 from cron.job where jobname = 'whatsapp-confirmations');
select cron.schedule('whatsapp-confirmations', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://uqbehyltueygiwmrwjvb.supabase.co/functions/v1/whatsapp-send',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_cron_secret')),
    body := '{}'::jsonb)
$$);

-- Copy this value into Edge Functions → Secrets as CRON_SECRET.
select decrypted_secret as cron_secret from vault.decrypted_secrets where name = 'whatsapp_cron_secret';
