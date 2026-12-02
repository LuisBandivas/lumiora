-- Phase 4 (ADR 0001): business workspaces, fixed roles, invitations, ownership transfer.
-- Additive. Clients still cannot write workspaces or memberships directly; every change goes through
-- the functions below, which check the caller's role in the database.
-- Not in this phase: assigning gallery rows to a business workspace. Storage paths and policies are
-- still owner-based, so teammates could not open such files. That arrives with business content (Phase 5).

-- Fixed role-to-permission table (one place to read, one place to change).
create function public.role_permits(p_role text, p_action text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_role
    when 'owner' then p_action in ('workspace.delete', 'workspace.transfer', 'members.manage', 'branding.manage',
                                   'events.manage', 'events.run', 'galleries.manage', 'content.write', 'content.read')
    when 'admin' then p_action in ('members.manage', 'branding.manage', 'events.manage', 'events.run',
                                   'galleries.manage', 'content.write', 'content.read')
    when 'operator' then p_action in ('events.run', 'content.write', 'content.read')
    when 'viewer' then p_action in ('content.read')
    else false
  end;
$$;

-- For RLS in later phases: does the caller hold this permission in that workspace?
create function public.workspace_can(p_workspace_id uuid, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.role_permits(public.workspace_role(p_workspace_id), p_action), false);
$$;

create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 254),
  role text not null check (role in ('admin', 'operator', 'viewer')),
  token uuid not null unique default gen_random_uuid(),
  invited_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  unique (workspace_id, email)
);
create index workspace_invitations_workspace_idx on public.workspace_invitations (workspace_id);

revoke all on public.workspace_invitations from anon, authenticated;
grant select on public.workspace_invitations to authenticated;
alter table public.workspace_invitations enable row level security;
create policy "managers read invitations" on public.workspace_invitations for select to authenticated
  using (public.workspace_can(workspace_id, 'members.manage'));

-- Shared guard. Returns the caller's role, or raises:
--   42501 when the caller is not signed in, is not a member, or lacks the permission;
--   22023 when the workspace is not a business workspace.
-- Non-members get 42501 whether or not the workspace exists, so ids cannot be probed.
create function public._workspace_guard(p_workspace_id uuid, p_action text default null) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  caller_role text;
  ws_kind text;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  caller_role := public.workspace_role(p_workspace_id);
  if caller_role is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_action is not null and not public.role_permits(caller_role, p_action) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select kind into ws_kind from public.workspaces where id = p_workspace_id;
  if ws_kind is distinct from 'business' then
    raise exception 'Only business workspaces support this' using errcode = '22023';
  end if;
  return caller_role;
end;
$$;

create function public.create_business_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  new_id uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 80 then
    raise exception 'Name must be 1 to 80 characters' using errcode = '22023';
  end if;
  insert into public.workspaces (kind, name, created_by) values ('business', trim(p_name), uid) returning id into new_id;
  insert into public.workspace_members (workspace_id, user_id, role) values (new_id, uid, 'owner');
  return new_id;
end;
$$;

create function public.rename_business_workspace(p_workspace_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._workspace_guard(p_workspace_id, 'branding.manage');
  if p_name is null or char_length(trim(p_name)) not between 1 and 80 then
    raise exception 'Name must be 1 to 80 characters' using errcode = '22023';
  end if;
  update public.workspaces set name = trim(p_name) where id = p_workspace_id;
end;
$$;

-- Returns the invitation token. Delivery (email or a copied link) is up to the caller; nothing is sent from here.
create function public.invite_to_workspace(p_workspace_id uuid, p_email text, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller_role text := public._workspace_guard(p_workspace_id, 'members.manage');
  clean_email text := lower(trim(coalesce(p_email, '')));
  new_token uuid;
begin
  if p_role is null or p_role not in ('admin', 'operator', 'viewer') then
    raise exception 'Role must be admin, operator or viewer' using errcode = '22023';
  end if;
  if clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(clean_email) > 254 then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  if caller_role = 'admin' and p_role = 'admin' then
    raise exception 'Only the owner can invite admins' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.workspace_members m join auth.users u on u.id = m.user_id
    where m.workspace_id = p_workspace_id and lower(u.email) = clean_email
  ) then
    raise exception 'That person is already a member' using errcode = '23505';
  end if;
  -- A new invitation replaces any earlier one for the same address.
  delete from public.workspace_invitations where workspace_id = p_workspace_id and email = clean_email;
  insert into public.workspace_invitations (workspace_id, email, role, invited_by)
    values (p_workspace_id, clean_email, p_role, (select auth.uid()))
    returning token into new_token;
  return new_token;
end;
$$;

create function public.revoke_workspace_invitation(p_invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inv record;
  caller_role text;
begin
  select workspace_id, role into inv from public.workspace_invitations where id = p_invitation_id;
  if not found then
    -- Same answer for a missing invitation and one in a workspace the caller cannot manage.
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  caller_role := public._workspace_guard(inv.workspace_id, 'members.manage');
  if caller_role = 'admin' and inv.role = 'admin' then
    raise exception 'Only the owner can revoke an admin invitation' using errcode = '42501';
  end if;
  delete from public.workspace_invitations where id = p_invitation_id;
end;
$$;

-- The invitation must be addressed to the signed-in account's own email, be unexpired, and is single use.
-- Every failure returns the same error so a token cannot be probed.
create function public.accept_workspace_invitation(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  inv record;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select i.id, i.workspace_id, i.role into inv
  from public.workspace_invitations i
  join auth.users u on lower(u.email) = i.email
  where i.token = p_token and i.expires_at > now() and u.id = uid;
  if not found then
    raise exception 'This invitation is invalid or has expired' using errcode = 'P0002';
  end if;
  insert into public.workspace_members (workspace_id, user_id, role) values (inv.workspace_id, uid, inv.role);
  delete from public.workspace_invitations where id = inv.id;
  return inv.workspace_id;
end;
$$;

-- Owner manages admins, operators and viewers. Admins manage operators and viewers only.
-- Nobody changes their own role, and the owner role only moves through a transfer.
create function public.change_member_role(p_workspace_id uuid, p_user_id uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  caller_role text := public._workspace_guard(p_workspace_id, 'members.manage');
  target_role text;
begin
  if p_role is null or p_role not in ('admin', 'operator', 'viewer') then
    raise exception 'Role must be admin, operator or viewer' using errcode = '22023';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'You cannot change your own role' using errcode = '42501';
  end if;
  select role into target_role from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
  if target_role is null then
    raise exception 'That person is not a member' using errcode = 'P0002';
  end if;
  if target_role = 'owner' then
    raise exception 'The owner role moves only through a transfer' using errcode = '42501';
  end if;
  if caller_role = 'admin' and (target_role = 'admin' or p_role = 'admin') then
    raise exception 'Only the owner can manage admins' using errcode = '42501';
  end if;
  update public.workspace_members set role = p_role where workspace_id = p_workspace_id and user_id = p_user_id;
end;
$$;

-- Any member can leave, except the owner (who must transfer or delete). Managers can remove others
-- under the same limits as change_member_role.
create function public.remove_workspace_member(p_workspace_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  caller_role text;
  target_role text;
begin
  if p_user_id = (select auth.uid()) then
    caller_role := public._workspace_guard(p_workspace_id);
    if caller_role = 'owner' then
      raise exception 'Transfer ownership or delete the workspace before leaving' using errcode = '42501';
    end if;
  else
    caller_role := public._workspace_guard(p_workspace_id, 'members.manage');
    select role into target_role from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
    if target_role is null then
      raise exception 'That person is not a member' using errcode = 'P0002';
    end if;
    if target_role = 'owner' or (caller_role = 'admin' and target_role = 'admin') then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  end if;
  delete from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
end;
$$;

create function public.transfer_workspace_ownership(p_workspace_id uuid, p_new_owner uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  perform public._workspace_guard(p_workspace_id, 'workspace.transfer');
  if p_new_owner = uid or not exists (
    select 1 from public.workspace_members where workspace_id = p_workspace_id and user_id = p_new_owner
  ) then
    raise exception 'Ownership can only go to another existing member' using errcode = '22023';
  end if;
  -- Demote first: there is a unique index allowing one owner per workspace.
  update public.workspace_members set role = 'admin' where workspace_id = p_workspace_id and user_id = uid;
  update public.workspace_members set role = 'owner' where workspace_id = p_workspace_id and user_id = p_new_owner;
end;
$$;

-- NOTE for Phase 5: deleting a workspace cascades its rows but not its Storage objects. Once business content
-- exists, this function (or an Edge Function that calls it) must remove the workspace's files first.
create function public.delete_business_workspace(p_workspace_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._workspace_guard(p_workspace_id, 'workspace.delete');
  delete from public.workspaces where id = p_workspace_id;
end;
$$;

-- Emails of members are visible to managers only (they are needed to run a team page).
create function public.workspace_member_directory(p_workspace_id uuid)
returns table (user_id uuid, email text, role text, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._workspace_guard(p_workspace_id, 'members.manage');
  return query
    select m.user_id, u.email::text, m.role, m.created_at
    from public.workspace_members m join auth.users u on u.id = m.user_id
    where m.workspace_id = p_workspace_id
    order by case m.role when 'owner' then 0 when 'admin' then 1 when 'operator' then 2 else 3 end, m.created_at;
end;
$$;

revoke all on function
  public.role_permits(text, text), public.workspace_can(uuid, text), public._workspace_guard(uuid, text),
  public.create_business_workspace(text), public.rename_business_workspace(uuid, text),
  public.invite_to_workspace(uuid, text, text), public.revoke_workspace_invitation(uuid),
  public.accept_workspace_invitation(uuid), public.change_member_role(uuid, uuid, text),
  public.remove_workspace_member(uuid, uuid), public.transfer_workspace_ownership(uuid, uuid),
  public.delete_business_workspace(uuid), public.workspace_member_directory(uuid)
from public, anon, authenticated;

-- _workspace_guard stays internal: only the functions above call it.
grant execute on function
  public.role_permits(text, text), public.workspace_can(uuid, text),
  public.create_business_workspace(text), public.rename_business_workspace(uuid, text),
  public.invite_to_workspace(uuid, text, text), public.revoke_workspace_invitation(uuid),
  public.accept_workspace_invitation(uuid), public.change_member_role(uuid, uuid, text),
  public.remove_workspace_member(uuid, uuid), public.transfer_workspace_ownership(uuid, uuid),
  public.delete_business_workspace(uuid), public.workspace_member_directory(uuid)
to authenticated;
