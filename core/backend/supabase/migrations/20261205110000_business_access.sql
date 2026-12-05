-- Approval-gated business access (ADR 0004). Until billing exists, an account may create business workspaces only after an
-- Ephemora administrator has approved it. Personal use and joining a workspace by invitation need no approval.
--
-- Clients never write these tables. A person submits a request through submit_business_access_request(); an administrator
-- decides in the Supabase dashboard by setting the request's status (approving it creates the approval) or by inserting or
-- deleting a row in business_access. Removing approval stops new workspaces and leaves existing ones working.
-- Additive: owners of existing business workspaces are approved by the backfill below, so nobody loses access.

-- Ephemora administrators. A plain list edited only in the dashboard; it is not a workspace role, so no workspace owner or
-- admin can add themselves. It is the list to notify when a request arrives (email comes with the email service).
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.business_access_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  business_name text not null check (char_length(business_name) between 1 and 80),
  contact text not null check (char_length(contact) between 3 and 254),
  intended_use text not null check (char_length(intended_use) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 500),
  -- The real clock, not the transaction start, so "latest request" is never ambiguous.
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  -- A declined request always says why, so the person can read it.
  check (status <> 'declined' or char_length(trim(coalesce(decision_reason, ''))) > 0)
);
-- One request waiting per person; a declined person can submit a new one.
create unique index business_access_requests_one_pending on public.business_access_requests (user_id) where status = 'pending';
create index business_access_requests_user_idx on public.business_access_requests (user_id, created_at desc);

-- A row here means the account is approved to create business workspaces.
create table public.business_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  approved_at timestamptz not null default now(),
  approved_by uuid references auth.users(id) on delete set null,
  request_id uuid references public.business_access_requests(id) on delete set null
);

-- Deciding a request: stamp the time, refuse to change a decision, and create the approval when approved.
create function public.business_access_request_decide() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if old.status <> 'pending' then
      raise exception 'A decided request cannot be changed' using errcode = '22023';
    end if;
    new.decided_at := now();
    if new.status = 'approved' then
      insert into public.business_access (user_id, approved_by, request_id)
      values (new.user_id, new.decided_by, new.id)
      on conflict (user_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;
create trigger business_access_request_decide before update on public.business_access_requests
  for each row execute function public.business_access_request_decide();
revoke all on function public.business_access_request_decide() from public, anon, authenticated;

-- Row level security on with no policies: the browser roles see and change nothing directly.
alter table public.platform_admins enable row level security;
alter table public.business_access_requests enable row level security;
alter table public.business_access enable row level security;
revoke all on public.platform_admins, public.business_access_requests, public.business_access from anon, authenticated;
-- Edge Functions (administrator emails, outcome emails) read them with the service role; see service_role_grants.
grant select on public.platform_admins, public.business_access_requests, public.business_access to service_role;

-- Backfill: the owner of every existing business workspace keeps the ability to create more.
insert into public.business_access (user_id)
select distinct m.user_id
from public.workspace_members m
join public.workspaces w on w.id = m.workspace_id
where w.kind = 'business' and m.role = 'owner'
on conflict (user_id) do nothing;

create function public.submit_business_access_request(p_business_name text, p_contact text, p_intended_use text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  clean_name text := trim(coalesce(p_business_name, ''));
  clean_contact text := trim(coalesce(p_contact, ''));
  clean_use text := trim(coalesce(p_intended_use, ''));
  new_id uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if char_length(clean_name) not between 1 and 80 then
    raise exception 'Enter your business name (up to 80 characters)' using errcode = '22023';
  end if;
  if char_length(clean_contact) not between 3 and 254 then
    raise exception 'Enter an email address or phone number where we can reach you' using errcode = '22023';
  end if;
  if char_length(clean_use) not between 1 and 1000 then
    raise exception 'Tell us how you plan to use Ephemora (up to 1,000 characters)' using errcode = '22023';
  end if;
  if exists (select 1 from public.business_access where user_id = uid) then
    raise exception 'This account already has business access' using errcode = '22023';
  end if;
  begin
    insert into public.business_access_requests (user_id, business_name, contact, intended_use)
    values (uid, clean_name, clean_contact, clean_use) returning id into new_id;
  exception when unique_violation then
    raise exception 'You already have a request waiting for review' using errcode = '23505';
  end;
  return new_id;
end;
$$;

-- The caller's own state: whether they are approved, and their latest request. Always one row for a signed-in caller.
create function public.my_business_access() returns table (approved boolean, request_status text, decision_reason text, submitted_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_access a where a.user_id = (select auth.uid())),
         r.status, r.decision_reason, r.created_at
  from (select 1) as one
  left join lateral (
    select q.status, q.decision_reason, q.created_at
    from public.business_access_requests q
    where q.user_id = (select auth.uid())
    order by q.created_at desc
    limit 1
  ) r on true;
$$;

revoke all on function public.submit_business_access_request(text, text, text), public.my_business_access() from public, anon, authenticated;
grant execute on function public.submit_business_access_request(text, text, text), public.my_business_access() to authenticated;

-- The gate. Creating a business workspace needs approval and stays within the per-account limit (a platform setting, 3 to
-- start). The lock keeps two quick requests from both passing the count.
create or replace function public.create_business_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  new_id uuid;
  max_workspaces integer;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not exists (select 1 from public.business_access where user_id = uid) then
    raise exception 'Business access has not been approved for this account' using errcode = '42501';
  end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 80 then
    raise exception 'Name must be 1 to 80 characters' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('business-create:' || uid::text));
  max_workspaces := public.platform_setting_int('max_business_workspaces', 3);
  if (select count(*) from public.workspaces where kind = 'business' and created_by = uid) >= max_workspaces then
    raise exception 'You have reached the limit of % business workspaces', max_workspaces using errcode = '53400';
  end if;
  insert into public.workspaces (kind, name, created_by) values ('business', trim(p_name), uid) returning id into new_id;
  insert into public.workspace_members (workspace_id, user_id, role) values (new_id, uid, 'owner');
  return new_id;
end;
$$;
