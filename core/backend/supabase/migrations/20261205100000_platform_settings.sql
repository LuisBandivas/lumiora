-- Platform settings (ADR 0003, decision 15): numbers that administrators change without a deployment. Safety limits stay in
-- environment settings; per-event values stay on the event. Clients never read or write this table: the database and the
-- Edge Functions (service role) read it, and an administrator edits it in the Supabase dashboard until an admin page exists.
--
-- Also raises the business workspace photo limit from the interim 500 to 2,000 and makes it read this table, because one full
-- event (cap up to 500) would otherwise use up a whole workspace. The limit stays interim until entitlements (ADR 0001, Phase 9).
-- Additive: no existing table changes, and a workspace already over 500 keeps its photos.
create table public.platform_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{0,59}$'),
  value integer not null check (value >= 0),
  description text not null default ''
);

alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from anon, authenticated;
-- No policies on purpose: with row level security on and no policy, the browser roles see and change nothing.
-- Edge Functions read it with the service role, which a hosted project may not grant by default (see service_role_grants).
grant select on public.platform_settings to service_role;

insert into public.platform_settings (key, value, description) values
  ('workspace_photo_limit', 2000, 'Photos allowed in one business workspace. Interim, until entitlements.'),
  ('default_event_cap', 200, 'Event-wide photo cap offered when an event is created. Used from the contribution phase.'),
  ('default_expiry_days', 7, 'Days after the event date when the contribute link stops accepting photos. Used from the contribution phase.'),
  ('max_business_workspaces', 3, 'Business workspaces one approved account may create. Used from the approval phase.');

-- Reads one setting, or the fallback when the row is missing. Only trusted code calls it (triggers and functions that run as
-- their owner), so the browser roles get no execute privilege.
create function public.platform_setting_int(p_key text, p_fallback integer) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value from public.platform_settings s where s.key = p_key), p_fallback);
$$;
revoke all on function public.platform_setting_int(text, integer) from public, anon, authenticated;

-- Same rule as before, with the business limit read from the settings instead of written into the function.
create or replace function public.check_gallery_creation_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer;
begin
  if (select w.kind from public.workspaces w where w.id = new.workspace_id) = 'business' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('workspace:' || new.workspace_id::text));
    v_limit := public.platform_setting_int('workspace_photo_limit', 2000);
    if (select count(*) from public.gallery_creations where workspace_id = new.workspace_id) >= v_limit then
      raise exception 'Workspace limit of % photos reached', v_limit;
    end if;
  else
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(new.owner_id::text));
    if (select count(*) from public.gallery_creations where owner_id = new.owner_id and workspace_id = new.workspace_id) >= 25 then
      raise exception 'Gallery limit of 25 creations reached';
    end if;
  end if;
  return new;
end;
$$;
