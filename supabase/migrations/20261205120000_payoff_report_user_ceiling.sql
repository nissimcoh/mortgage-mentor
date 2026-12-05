-- claim_payoff_report_read() is callable by any signed-in user straight
-- through the Supabase API, with limits of their own choosing. The per-user
-- ceiling was 50 while the site asks for 10, so one account could spend 50
-- of the site-wide daily reads (without ever calling the model) and lock the
-- feature for everyone else. The per-user ceiling now equals the site's
-- default, so calling the function directly gains nothing over the upload
-- route. PAYOFF_REPORT_DAILY_LIMIT can still lower it, no longer raise it.
-- Signed-out callers (the anon role, which Supabase grants every new
-- function to) also lose execute, as on the other definer functions.
-- Everything else is unchanged from 20261117230000_payoff_report_reads.sql.

create or replace function public.claim_payoff_report_read(user_limit integer, site_limit integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  -- Callers pass the limits, but can never raise them past these ceilings.
  user_cap integer := least(greatest(coalesce(user_limit, 0), 0), 10);
  site_cap integer := least(greatest(coalesce(site_limit, 0), 0), 1000);
begin
  if caller is null then
    return 'unauthenticated';
  end if;

  perform pg_advisory_xact_lock(hashtext('public.claim_payoff_report_read'));

  if (select count(*) from public.payoff_report_reads
      where read_at > now() - interval '24 hours') >= site_cap then
    return 'site-limit';
  end if;

  if (select count(*) from public.payoff_report_reads
      where user_id = caller and read_at > now() - interval '24 hours') >= user_cap then
    return 'user-limit';
  end if;

  insert into public.payoff_report_reads (user_id) values (caller);
  return 'ok';
end;
$$;

revoke all on function public.claim_payoff_report_read(integer, integer) from public, anon;
grant execute on function public.claim_payoff_report_read(integer, integer) to authenticated;
