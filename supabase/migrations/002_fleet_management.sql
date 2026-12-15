-- Fleet & warehouse management (run once on a database created from an older schema.sql).
-- Supabase: SQL Editor → New query → paste → Run. Safe to run again.

-- Admins can remove vehicles (insert and update policies already exist).
drop policy if exists "vehicles admin delete" on vehicles;
create policy "vehicles admin delete" on vehicles for delete using (org_id = my_org() and is_admin());

-- Activity log now also covers drivers and warehouses.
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
      where k not in ('events', 'org_id') and (o -> k) is distinct from (n -> k);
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
      when 'drivers' then 'driver' when 'warehouses' then 'warehouse' else tg_table_name end,
    coalesce(r ->> 'id', r ->> 'mode'),
    tg_op,
    diff
  );
  return null;
end $$;

drop trigger if exists drivers_audit on drivers;
create trigger drivers_audit after insert or update or delete on drivers for each row execute function log_change();
drop trigger if exists warehouses_audit on warehouses;
create trigger warehouses_audit after insert or update or delete on warehouses for each row execute function log_change();
