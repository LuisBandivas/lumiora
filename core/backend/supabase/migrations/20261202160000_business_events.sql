-- Phase 5 (ADR 0001): business events, event galleries, workspace-based photos and storage.
-- Personal behaviour must not change: personal rows keep owner_id-based access and <user_id>/ storage paths.
-- Business photos belong to the workspace (workspace_id); owner_id records the uploader.
-- Prerequisite: every gallery row has a workspace_id (backfilled in Phase 3 and verified on hosted).

-- Safe cast used by storage policies: the first path segment is a user id or a workspace id, never trusted.
create function public.safe_uuid(p_text text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end;
$$;
revoke all on function public.safe_uuid(text) from public, anon;
grant execute on function public.safe_uuid(text) to authenticated;

-- ---- A workspace must not be deleted because its creator's account was ----
-- Personal workspaces are removed explicitly by the account-deletion trigger below.
alter table public.workspaces alter column created_by drop not null;
alter table public.workspaces drop constraint workspaces_created_by_fkey;
alter table public.workspaces add constraint workspaces_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

-- ---- Events ----
create table public.events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  event_date date,
  client_name text check (client_name is null or char_length(trim(client_name)) between 1 and 80),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create index events_workspace_idx on public.events (workspace_id, event_date desc nulls last, created_at desc);

-- ---- Gallery tables: workspace is mandatory, constraints follow the workspace ----
alter table public.gallery_folders alter column workspace_id set not null;
alter table public.gallery_creations alter column workspace_id set not null;
alter table public.gallery_shares alter column workspace_id set not null;
alter table public.custom_assets alter column workspace_id set not null;

alter table public.gallery_folders add constraint gallery_folders_id_workspace_unique unique (id, workspace_id);
alter table public.gallery_creations add constraint gallery_creations_id_workspace_unique unique (id, workspace_id);

-- An event's gallery is a folder linked to exactly one event in the same workspace.
alter table public.gallery_folders add column event_id uuid unique;
alter table public.gallery_folders add constraint gallery_folders_event_fkey
  foreign key (event_id, workspace_id) references public.events(id, workspace_id) on delete cascade;

-- Owner-based composite constraints would reject a teammate's photo in a shared gallery; replace them.
do $$
declare
  c record;
begin
  for c in
    select conrelid::regclass::text as tbl, conname
    from pg_constraint
    where contype = 'f'
      and conrelid in ('public.gallery_creations'::regclass, 'public.gallery_shares'::regclass)
      and confrelid in ('public.gallery_folders'::regclass, 'public.gallery_creations'::regclass)
      and pg_get_constraintdef(oid) ~ 'FOREIGN KEY \(.*, owner_id\)'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
  for c in
    select conname from pg_constraint
    where contype = 'c' and conrelid = 'public.gallery_creations'::regclass
      and pg_get_constraintdef(oid) like '%owner_id%' and pg_get_constraintdef(oid) like '%/%'
  loop
    execute format('alter table public.gallery_creations drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.gallery_creations add constraint gallery_creations_folder_workspace_fkey
  foreign key (folder_id, workspace_id) references public.gallery_folders(id, workspace_id) on delete set null (folder_id);
alter table public.gallery_shares add constraint gallery_shares_creation_workspace_fkey
  foreign key (creation_id, workspace_id) references public.gallery_creations(id, workspace_id) on delete cascade;
alter table public.gallery_shares add constraint gallery_shares_folder_workspace_fkey
  foreign key (folder_id, workspace_id) references public.gallery_folders(id, workspace_id) on delete cascade;
-- Personal files live under <user_id>/, business files under <workspace_id>/.
alter table public.gallery_creations add constraint gallery_creations_png_path_check
  check (png_path like owner_id::text || '/%' or png_path like workspace_id::text || '/%');
alter table public.gallery_creations add constraint gallery_creations_thumbnail_path_check
  check (thumbnail_path like owner_id::text || '/%' or thumbnail_path like workspace_id::text || '/%');

-- ---- The database chooses a row's workspace; clients never do ----
-- Business rows enter only through an event gallery (created by create_event); everything else is personal.
create function public.set_row_workspace_id() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  personal uuid := (select w.id from public.workspaces w where w.created_by = new.owner_id and w.kind = 'personal');
  target uuid;
begin
  if tg_table_name = 'gallery_folders' then
    if new.event_id is null then new.workspace_id := personal; end if;
  elsif tg_table_name = 'gallery_creations' then
    if new.folder_id is not null then
      select f.workspace_id into target from public.gallery_folders f where f.id = new.folder_id;
    end if;
    new.workspace_id := coalesce(target, personal);
  elsif tg_table_name = 'gallery_shares' then
    if new.creation_id is not null then
      select c.workspace_id into target from public.gallery_creations c where c.id = new.creation_id;
    elsif new.folder_id is not null then
      select f.workspace_id into target from public.gallery_folders f where f.id = new.folder_id;
    end if;
    new.workspace_id := coalesce(target, personal);
  else
    new.workspace_id := personal;
  end if;
  return new;
end;
$$;
revoke all on function public.set_row_workspace_id() from public, anon, authenticated;

drop trigger gallery_folders_workspace on public.gallery_folders;
drop trigger gallery_creations_workspace on public.gallery_creations;
drop trigger gallery_shares_workspace on public.gallery_shares;
drop trigger custom_assets_workspace on public.custom_assets;
drop function public.set_personal_workspace_id();

-- The creation trigger name sorts before gallery_creation_limit so the limit sees the workspace.
create trigger gallery_folders_workspace before insert or update of owner_id, workspace_id, event_id on public.gallery_folders
  for each row execute function public.set_row_workspace_id();
create trigger gallery_creation_0_workspace before insert or update of owner_id, workspace_id, folder_id on public.gallery_creations
  for each row execute function public.set_row_workspace_id();
create trigger gallery_shares_workspace before insert or update of owner_id, workspace_id, creation_id, folder_id on public.gallery_shares
  for each row execute function public.set_row_workspace_id();
create trigger custom_assets_workspace before insert or update of owner_id, workspace_id on public.custom_assets
  for each row execute function public.set_row_workspace_id();

-- ---- Limits: 25 per person in the personal gallery; 500 per business workspace (interim, until entitlements) ----
create or replace function public.check_gallery_creation_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select w.kind from public.workspaces w where w.id = new.workspace_id) = 'business' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('workspace:' || new.workspace_id::text));
    if (select count(*) from public.gallery_creations where workspace_id = new.workspace_id) >= 500 then
      raise exception 'Workspace limit of 500 photos reached';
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

-- ---- Row level security ----
revoke all on public.events from anon, authenticated;
grant select on public.events to authenticated;
alter table public.events enable row level security;
create policy "members read events" on public.events for select to authenticated
  using (public.workspace_can(workspace_id, 'content.read'));

-- Existing owner policies now apply to personal rows only, so a person removed from a workspace
-- keeps no access to the photos they uploaded there.
drop policy "owners manage folders" on public.gallery_folders;
drop policy "owners manage creations" on public.gallery_creations;
drop policy "owners manage shares" on public.gallery_shares;

create policy "owners manage personal folders" on public.gallery_folders for all to authenticated
  using (owner_id = (select auth.uid()) and event_id is null
         and workspace_id = md5('workspace:personal:' || (select auth.uid())::text)::uuid)
  with check (owner_id = (select auth.uid()) and event_id is null
         and workspace_id = md5('workspace:personal:' || (select auth.uid())::text)::uuid);
create policy "members read event galleries" on public.gallery_folders for select to authenticated
  using (event_id is not null and public.workspace_can(workspace_id, 'content.read'));

create policy "owners manage personal creations" on public.gallery_creations for all to authenticated
  using (owner_id = (select auth.uid())
         and workspace_id = md5('workspace:personal:' || (select auth.uid())::text)::uuid)
  with check (owner_id = (select auth.uid())
         and workspace_id = md5('workspace:personal:' || (select auth.uid())::text)::uuid);
create policy "members read business photos" on public.gallery_creations for select to authenticated
  using (public.workspace_can(workspace_id, 'content.read'));
create policy "members save into active events" on public.gallery_creations for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and public.workspace_can(workspace_id, 'content.write')
    and exists (
      select 1 from public.gallery_folders f join public.events e on e.id = f.event_id
      where f.id = folder_id and e.status = 'active'
    )
  );
create policy "members delete business photos" on public.gallery_creations for delete to authenticated
  using (
    public.workspace_can(workspace_id, 'galleries.manage')
    or (owner_id = (select auth.uid()) and public.workspace_can(workspace_id, 'content.write'))
  );

create policy "owners manage personal shares" on public.gallery_shares for all to authenticated
  using (owner_id = (select auth.uid())
         and workspace_id = md5('workspace:personal:' || (select auth.uid())::text)::uuid)
  with check (owner_id = (select auth.uid())
         and workspace_id = md5('workspace:personal:' || (select auth.uid())::text)::uuid);
create policy "managers manage business shares" on public.gallery_shares for all to authenticated
  using (public.workspace_can(workspace_id, 'galleries.manage'))
  with check (owner_id = (select auth.uid()) and public.workspace_can(workspace_id, 'galleries.manage'));

-- ---- Storage: business files live under <workspace_id>/ in the same private bucket ----
create policy "members read business files" on storage.objects for select to authenticated
  using (bucket_id = 'gallery-private'
         and public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'content.read'));
create policy "members upload business files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gallery-private'
    and public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'content.write')
    and exists (
      select 1 from public.gallery_creations c
      where c.workspace_id = public.safe_uuid((storage.foldername(storage.objects.name))[1])
        and c.owner_id = (select auth.uid())
        and (c.png_path = storage.objects.name or c.thumbnail_path = storage.objects.name)
    )
  );
create policy "members remove business files" on storage.objects for delete to authenticated
  using (
    bucket_id = 'gallery-private'
    and (
      public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'galleries.manage')
      or (public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'content.write')
          and owner_id = (select auth.uid())::text)
    )
  );

-- ---- My gallery stays personal ----
create or replace function public.gallery_overview() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with me as (select md5('workspace:personal:' || (select auth.uid())::text)::uuid as ws)
  select jsonb_build_object(
    'total', (select count(*) from public.gallery_creations c, me
              where c.owner_id = (select auth.uid()) and c.workspace_id = me.ws),
    'unfiled', (select count(*) from public.gallery_creations c, me
                where c.owner_id = (select auth.uid()) and c.workspace_id = me.ws and c.folder_id is null),
    'folders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'name', f.name, 'created_at', f.created_at,
        'count', (select count(*) from public.gallery_creations c
                  where c.owner_id = f.owner_id and c.folder_id = f.id and c.workspace_id = f.workspace_id)
      ) order by f.created_at)
      from public.gallery_folders f, me
      where f.owner_id = (select auth.uid()) and f.workspace_id = me.ws and f.event_id is null
    ), '[]'::jsonb)
  );
$$;

create or replace function public.gallery_page(
  p_folder_id uuid default null,
  p_unfiled boolean default false,
  p_search text default null,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 24
) returns setof public.gallery_creations
language sql stable security invoker set search_path = '' as $$
  select c.*
  from public.gallery_creations c
  where c.owner_id = (select auth.uid())
    and c.workspace_id = md5('workspace:personal:' || (select auth.uid())::text)::uuid
    and (p_folder_id is null or c.folder_id = p_folder_id)
    and (not p_unfiled or c.folder_id is null)
    and (p_search is null or btrim(p_search) = '' or c.title ilike
         '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%')
    and (p_before_at is null or (c.created_at, c.id) < (p_before_at, p_before_id))
  order by c.created_at desc, c.id desc
  limit greatest(1, least(coalesce(p_limit, 24), 61));
$$;

-- Keyset page of one event's gallery. SECURITY INVOKER: row level security decides who can see what.
create function public.event_gallery_page(
  p_event_id uuid,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 24
) returns setof public.gallery_creations
language sql stable security invoker set search_path = '' as $$
  select c.*
  from public.gallery_creations c
  join public.gallery_folders f on f.id = c.folder_id and f.workspace_id = c.workspace_id
  where f.event_id = p_event_id
    and (p_before_at is null or (c.created_at, c.id) < (p_before_at, p_before_id))
  order by c.created_at desc, c.id desc
  limit greatest(1, least(coalesce(p_limit, 24), 61));
$$;

-- ---- Event management (owners and admins) ----
create function public.create_event(p_workspace_id uuid, p_name text, p_event_date date, p_client_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  clean_name text := trim(coalesce(p_name, ''));
  clean_client text := nullif(trim(coalesce(p_client_name, '')), '');
begin
  perform public._workspace_guard(p_workspace_id, 'events.manage');
  if char_length(clean_name) not between 1 and 60 then
    raise exception 'Event name must be 1 to 60 characters' using errcode = '22023';
  end if;
  if clean_client is not null and char_length(clean_client) > 80 then
    raise exception 'Client name must be 80 characters or fewer' using errcode = '22023';
  end if;
  insert into public.events (workspace_id, name, event_date, client_name, created_by)
    values (p_workspace_id, clean_name, p_event_date, clean_client, (select auth.uid()))
    returning id into new_id;
  insert into public.gallery_folders (owner_id, name, workspace_id, event_id)
    values ((select auth.uid()), clean_name, p_workspace_id, new_id);
  return new_id;
end;
$$;

create function public.update_event(p_event_id uuid, p_name text, p_event_date date, p_client_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  clean_name text := trim(coalesce(p_name, ''));
  clean_client text := nullif(trim(coalesce(p_client_name, '')), '');
begin
  select e.workspace_id into ws from public.events e where e.id = p_event_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  if char_length(clean_name) not between 1 and 60 then
    raise exception 'Event name must be 1 to 60 characters' using errcode = '22023';
  end if;
  if clean_client is not null and char_length(clean_client) > 80 then
    raise exception 'Client name must be 80 characters or fewer' using errcode = '22023';
  end if;
  update public.events set name = clean_name, event_date = p_event_date, client_name = clean_client where id = p_event_id;
  update public.gallery_folders set name = clean_name where event_id = p_event_id;
end;
$$;

create function public.set_event_status(p_event_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select e.workspace_id into ws from public.events e where e.id = p_event_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  if p_status is null or p_status not in ('active', 'archived') then
    raise exception 'Status must be active or archived' using errcode = '22023';
  end if;
  update public.events set status = p_status where id = p_event_id;
end;
$$;

-- Blocked while the gallery has photos, so no Storage files are left behind.
create function public.delete_event(p_event_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select e.workspace_id into ws from public.events e where e.id = p_event_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  if exists (
    select 1 from public.gallery_creations c join public.gallery_folders f on f.id = c.folder_id
    where f.event_id = p_event_id
  ) then
    raise exception 'Delete the photos in this event first' using errcode = '55006';
  end if;
  delete from public.events where id = p_event_id;
end;
$$;

-- A workspace with photos cannot be deleted either (its files would be orphaned).
create or replace function public.delete_business_workspace(p_workspace_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._workspace_guard(p_workspace_id, 'workspace.delete');
  if exists (select 1 from public.gallery_creations c where c.workspace_id = p_workspace_id) then
    raise exception 'Delete the photos in this workspace first' using errcode = '55006';
  end if;
  delete from public.workspaces where id = p_workspace_id;
end;
$$;

revoke all on function
  public.create_event(uuid, text, date, text), public.update_event(uuid, text, date, text),
  public.set_event_status(uuid, text), public.delete_event(uuid),
  public.event_gallery_page(uuid, timestamptz, uuid, integer), public.delete_business_workspace(uuid),
  public.gallery_overview(), public.gallery_page(uuid, boolean, text, timestamptz, uuid, integer)
from public, anon, authenticated;
grant execute on function
  public.create_event(uuid, text, date, text), public.update_event(uuid, text, date, text),
  public.set_event_status(uuid, text), public.delete_event(uuid),
  public.event_gallery_page(uuid, timestamptz, uuid, integer), public.delete_business_workspace(uuid),
  public.gallery_overview(), public.gallery_page(uuid, boolean, text, timestamptz, uuid, integer)
to authenticated;

-- ---- Account deletion ----
-- An owner must transfer or delete their business workspaces first. Otherwise business photos pass to the
-- workspace owner, and the person's personal workspace (and its content) is removed.
create function public.handle_user_delete_workspaces() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
    where m.user_id = old.id and m.role = 'owner' and w.kind = 'business'
  ) then
    raise exception 'Transfer or delete your business workspaces before deleting your account' using errcode = '55006';
  end if;
  update public.gallery_creations c set owner_id = (
      select m.user_id from public.workspace_members m where m.workspace_id = c.workspace_id and m.role = 'owner')
    where c.owner_id = old.id and c.workspace_id in (select w.id from public.workspaces w where w.kind = 'business');
  update public.gallery_folders f set owner_id = (
      select m.user_id from public.workspace_members m where m.workspace_id = f.workspace_id and m.role = 'owner')
    where f.owner_id = old.id and f.workspace_id in (select w.id from public.workspaces w where w.kind = 'business');
  update public.gallery_shares s set owner_id = (
      select m.user_id from public.workspace_members m where m.workspace_id = s.workspace_id and m.role = 'owner')
    where s.owner_id = old.id and s.workspace_id in (select w.id from public.workspaces w where w.kind = 'business');
  delete from public.workspaces where created_by = old.id and kind = 'personal';
  return old;
end;
$$;
revoke all on function public.handle_user_delete_workspaces() from public, anon, authenticated;
create trigger handle_user_delete_workspaces before delete on auth.users
  for each row execute function public.handle_user_delete_workspaces();
