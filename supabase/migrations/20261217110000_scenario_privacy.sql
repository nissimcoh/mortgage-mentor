-- Admin UI uses admin_usage_snapshot (counts and timestamps only) and
-- admin_set_user_role. Neither needs direct access to other borrowers' rows.
drop policy if exists "admins can select all scenarios" on public.mortgage_scenarios;

-- Legacy SECURITY DEFINER RPCs bypass RLS, including via cascading deletes.
-- Keep the definitions for migration history, but remove all browser access.
revoke execute on function public.admin_list_scenarios(),
  public.admin_delete_scenario(uuid), public.admin_delete_user(uuid),
  public.admin_list_users() from public, anon, authenticated;
