-- Signed-in users can write their own scenario rows straight through the
-- Supabase API, not only through the site. RLS limits WHOSE rows they write,
-- but nothing limited how large or how many, so one account could fill the
-- database. The site's own rows are a few KB each.

-- "not valid": enforced on every new or changed row without re-checking (or
-- failing on) the rows already stored.
alter table public.mortgage_scenarios
  drop constraint if exists mortgage_scenarios_payload_size,
  add constraint mortgage_scenarios_payload_size check (
    octet_length(input_payload::text) <= 32768
    and octet_length(result_snapshot::text) <= 8192
    and octet_length(market_references::text) <= 16384
    and char_length(calculator_version) <= 100
  ) not valid;

-- At most 200 saved scenarios per account. The site recognizes the message
-- and asks the user to delete an old one.
create or replace function public.enforce_scenario_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- One insert at a time per account, so parallel requests can't overshoot.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('public.enforce_scenario_limit'),
    pg_catalog.hashtext(new.user_id::text)
  );
  if (select count(*) from public.mortgage_scenarios where user_id = new.user_id) >= 200 then
    raise exception 'SCENARIO_LIMIT' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Runs only as a trigger; nobody calls it directly.
revoke all on function public.enforce_scenario_limit() from public, anon, authenticated;

drop trigger if exists mortgage_scenarios_enforce_limit on public.mortgage_scenarios;
create trigger mortgage_scenarios_enforce_limit
  before insert on public.mortgage_scenarios
  for each row execute function public.enforce_scenario_limit();
