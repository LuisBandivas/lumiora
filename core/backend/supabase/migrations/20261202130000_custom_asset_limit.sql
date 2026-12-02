-- Cap custom assets per account, mirroring the 25-creation gallery limit.
-- Additive: existing rows and policies are untouched. Accounts already over the limit keep their
-- assets and simply cannot add more.
create function public.check_custom_asset_limit() returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('custom_assets:' || new.owner_id::text));
  if (select count(*) from public.custom_assets where owner_id = new.owner_id) >= 25 then
    raise exception 'Custom asset limit of 25 reached';
  end if;
  return new;
end;
$$;
create trigger custom_asset_limit before insert on public.custom_assets
  for each row execute function public.check_custom_asset_limit();
