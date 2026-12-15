-- Table privileges for signed-in users (newer Supabase projects grant none by default).
-- Needed if the app shows "permission denied for table ...". Safe to run again.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  organizations, profiles, customers, drivers, vehicles, warehouses,
  shipments, invoices, rate_cards, invitations to authenticated;
grant select on audit_log to authenticated;
grant execute on function public.my_org(), public.my_role(), public.my_customer(),
  public.is_staff(), public.is_admin() to authenticated;
