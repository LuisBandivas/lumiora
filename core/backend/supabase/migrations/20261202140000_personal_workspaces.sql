-- Phase 3 (ADR 0001): personal workspaces, membership, and a workspace_id on gallery tables.
-- Additive only. Existing owner_id columns, owner-based RLS policies and Storage paths are untouched;
-- nothing reads workspace_id yet. Business workspaces, roles management and workspace-based policies
-- arrive in later phases.

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('personal', 'business')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
-- One personal workspace per user.
create unique index workspaces_one_personal_per_user on public.workspaces (created_by) where kind = 'personal';
create index workspaces_created_by_idx on public.workspaces (created_by);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'operator', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
-- Exactly one owner per workspace.
create unique index workspace_members_one_owner on public.workspace_members (workspace_id) where role = 'owner';
create index workspace_members_user_idx on public.workspace_members (user_id);

-- Supabase grants new public tables to anon/authenticated by default; clients get read-only access here.
revoke all on public.workspaces, public.workspace_members from anon, authenticated;
grant select on public.workspaces, public.workspace_members to authenticated;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

-- Membership helpers. SECURITY DEFINER so policies on workspace_members can call them without recursing.
create function public.is_workspace_member(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  );
$$;
create function public.workspace_role(p_workspace_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid());
$$;
revoke all on function public.is_workspace_member(uuid), public.workspace_role(uuid) from public, anon;
grant execute on function public.is_workspace_member(uuid), public.workspace_role(uuid) to authenticated;

create policy "members read workspaces" on public.workspaces for select to authenticated
  using (public.is_workspace_member(id));
create policy "members read memberships" on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_workspace_member(workspace_id));

-- Personal workspace creation. The id is derived from the user id so every environment gets the same value.
create function public.create_personal_workspace(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid := md5('workspace:personal:' || p_user_id::text)::uuid;
begin
  insert into public.workspaces (id, kind, name, created_by) values (ws, 'personal', 'Personal', p_user_id)
    on conflict do nothing;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, p_user_id, 'owner')
    on conflict do nothing;
end;
$$;

create function public.handle_new_user_workspace() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.create_personal_workspace(new.id);
  return new;
end;
$$;
create trigger create_personal_workspace_on_signup after insert on auth.users
  for each row execute function public.handle_new_user_workspace();

-- Idempotent backfill for users that predate this migration. Returns how many workspaces it created.
create function public.backfill_personal_workspaces() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  missing uuid;
  created integer := 0;
begin
  for missing in
    select u.id from auth.users u
    where not exists (select 1 from public.workspaces w where w.created_by = u.id and w.kind = 'personal')
    order by u.created_at, u.id
  loop
    perform public.create_personal_workspace(missing);
    created := created + 1;
  end loop;
  return created;
end;
$$;

revoke all on function public.create_personal_workspace(uuid), public.handle_new_user_workspace(),
  public.backfill_personal_workspaces() from public, anon, authenticated;

select public.backfill_personal_workspaces();

-- workspace_id on gallery tables. Nullable for now; made NOT NULL only after the replacement is verified.
alter table public.gallery_folders add column workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.gallery_creations add column workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.gallery_shares add column workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.custom_assets add column workspace_id uuid references public.workspaces(id) on delete cascade;

update public.gallery_folders t set workspace_id = w.id
  from public.workspaces w where w.created_by = t.owner_id and w.kind = 'personal' and t.workspace_id is null;
update public.gallery_creations t set workspace_id = w.id
  from public.workspaces w where w.created_by = t.owner_id and w.kind = 'personal' and t.workspace_id is null;
update public.gallery_shares t set workspace_id = w.id
  from public.workspaces w where w.created_by = t.owner_id and w.kind = 'personal' and t.workspace_id is null;
update public.custom_assets t set workspace_id = w.id
  from public.workspaces w where w.created_by = t.owner_id and w.kind = 'personal' and t.workspace_id is null;

create index gallery_folders_workspace_idx on public.gallery_folders (workspace_id);
create index gallery_creations_workspace_idx on public.gallery_creations (workspace_id, created_at desc);
create index gallery_shares_workspace_idx on public.gallery_shares (workspace_id);
create index custom_assets_workspace_idx on public.custom_assets (workspace_id);

-- Until business workspaces exist, every row belongs to its owner's personal workspace. The database sets it,
-- so a client cannot point its rows at someone else's workspace.
create function public.set_personal_workspace_id() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.workspace_id := (
    select w.id from public.workspaces w where w.created_by = new.owner_id and w.kind = 'personal'
  );
  return new;
end;
$$;
revoke all on function public.set_personal_workspace_id() from public, anon, authenticated;

create trigger gallery_folders_workspace before insert or update of owner_id, workspace_id on public.gallery_folders
  for each row execute function public.set_personal_workspace_id();
create trigger gallery_creations_workspace before insert or update of owner_id, workspace_id on public.gallery_creations
  for each row execute function public.set_personal_workspace_id();
create trigger gallery_shares_workspace before insert or update of owner_id, workspace_id on public.gallery_shares
  for each row execute function public.set_personal_workspace_id();
create trigger custom_assets_workspace before insert or update of owner_id, workspace_id on public.custom_assets
  for each row execute function public.set_personal_workspace_id();
