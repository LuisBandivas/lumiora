-- Signed-in contributions to an event gallery (ADR 0003, Phase D). A signed-in person who holds an event's contribute link can
-- add photos to that one gallery without being a member of the workspace. Everything a participant does goes through the
-- `event-contribution` Edge Function, which calls the service-only functions below; no Storage or table policy is opened to
-- non-members. Hosts (owners and admins, `events.manage`) configure it with the functions further down.
-- Additive: existing photos default to approved and not contributed, so nothing changes for members.

-- ---- Photos: held for review, and added through a contribute link ----
alter table public.gallery_creations
  add column review_status text not null default 'approved' check (review_status in ('approved', 'pending')),
  add column contributed boolean not null default false;
-- Counts per event gallery stay cheap: caps and rate limits look only at contributed rows.
create index gallery_creations_contributed_idx on public.gallery_creations (folder_id, created_at desc) where contributed;

-- ---- Per-event settings and the contribute link (one row per event) ----
create table public.event_contributions (
  event_id uuid primary key,
  workspace_id uuid not null,
  -- A second capability, separate from the view link in gallery_shares: this one only adds photos to this gallery.
  token uuid not null unique default gen_random_uuid(),
  enabled boolean not null default false,
  event_cap integer not null check (event_cap between 1 and 10000),
  expires_at timestamptz not null,
  participants_can_delete boolean not null default false,
  approve_first boolean not null default false,
  -- team: only members see photos; own: a participant sees their own; link: the view link shows the whole gallery.
  visibility text not null default 'team' check (visibility in ('team', 'own', 'link')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (event_id, workspace_id) references public.events(id, workspace_id) on delete cascade
);

-- ---- Signed-in people who have added photos to an event ----
create table public.event_participants (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_participants_user_idx on public.event_participants (user_id);

-- ---- Reports: a participant flags a photo for the host, who decides. Nothing is deleted by a report. ----
create table public.creation_reports (
  id uuid primary key default gen_random_uuid(),
  creation_id uuid not null references public.gallery_creations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  reporter_id uuid references auth.users(id) on delete set null,
  reason text check (reason is null or char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  unique (creation_id, reporter_id)
);
create index creation_reports_workspace_idx on public.creation_reports (workspace_id, created_at desc);

-- Clients read these only as hosts (events.manage); every change goes through the functions below.
alter table public.event_contributions enable row level security;
alter table public.event_participants enable row level security;
alter table public.creation_reports enable row level security;
revoke all on public.event_contributions, public.event_participants, public.creation_reports from anon, authenticated;
grant select on public.event_contributions, public.event_participants, public.creation_reports to authenticated;
create policy "hosts read contribution settings" on public.event_contributions for select to authenticated
  using (public.workspace_can(workspace_id, 'events.manage'));
create policy "hosts read participants" on public.event_participants for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and public.workspace_can(e.workspace_id, 'events.manage')));
create policy "hosts read reports" on public.creation_reports for select to authenticated
  using (public.workspace_can(workspace_id, 'events.manage'));

-- ---- Host functions (owners and admins) ----

-- Turns contributions on or off and edits the settings. Null keeps the current value (or the default on first use). Returns
-- the contribute link token. The cap and expiry are chosen when the event is created or here, and can change at any time:
-- lowering the cap below the number of photos deletes nothing, it only stops new uploads.
create function public.set_event_contributions(
  p_event_id uuid,
  p_enabled boolean,
  p_event_cap integer default null,
  p_expires_at timestamptz default null,
  p_participants_can_delete boolean default null,
  p_approve_first boolean default null,
  p_visibility text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events%rowtype;
  existing public.event_contributions%rowtype;
  new_cap integer;
  new_expiry timestamptz;
  new_visibility text;
  result uuid;
begin
  select * into ev from public.events e where e.id = p_event_id;
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ev.workspace_id, 'events.manage');
  if p_enabled is null then raise exception 'Say whether contributions are on' using errcode = '22023'; end if;
  select * into existing from public.event_contributions c where c.event_id = p_event_id;

  new_cap := coalesce(p_event_cap, existing.event_cap, public.platform_setting_int('default_event_cap', 200));
  if new_cap not between 1 and 10000 then
    raise exception 'The photo limit for the event must be between 1 and 10000' using errcode = '22023';
  end if;
  new_visibility := coalesce(p_visibility, existing.visibility, 'team');
  if new_visibility not in ('team', 'own', 'link') then
    raise exception 'Who sees the gallery must be team, own or link' using errcode = '22023';
  end if;
  -- Default expiry: the event date (or today) plus the platform setting, to the end of that day (UTC).
  new_expiry := coalesce(p_expires_at, existing.expires_at,
    ((coalesce(ev.event_date, current_date) + public.platform_setting_int('default_expiry_days', 7) + 1)::timestamp at time zone 'UTC'));
  if p_enabled and new_expiry <= now() then
    raise exception 'Choose an expiry in the future' using errcode = '22023';
  end if;

  insert into public.event_contributions as c (event_id, workspace_id, enabled, event_cap, expires_at, participants_can_delete, approve_first, visibility)
  values (p_event_id, ev.workspace_id, p_enabled, new_cap, new_expiry,
          coalesce(p_participants_can_delete, existing.participants_can_delete, false),
          coalesce(p_approve_first, existing.approve_first, false), new_visibility)
  on conflict (event_id) do update set
    enabled = excluded.enabled, event_cap = excluded.event_cap, expires_at = excluded.expires_at,
    participants_can_delete = excluded.participants_can_delete, approve_first = excluded.approve_first,
    visibility = excluded.visibility, updated_at = now()
  returning c.token into result;
  return result;
end;
$$;

-- A new contribute link. Every copy of the old one stops working at once.
create function public.rotate_event_contribution_link(p_event_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  result uuid;
begin
  select e.workspace_id into ws from public.events e where e.id = p_event_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  update public.event_contributions c set token = gen_random_uuid(), updated_at = now() where c.event_id = p_event_id returning c.token into result;
  if result is null then raise exception 'Contributions have not been set up for this event' using errcode = 'P0002'; end if;
  return result;
end;
$$;

-- Blocks or unblocks one participant. A blocked account can add nothing more; photos already added stay until the host deletes them.
create function public.set_event_participant_blocked(p_event_id uuid, p_user_id uuid, p_blocked boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select e.workspace_id into ws from public.events e where e.id = p_event_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  if p_blocked is null then raise exception 'Say whether to block' using errcode = '22023'; end if;
  update public.event_participants p set blocked = p_blocked where p.event_id = p_event_id and p.user_id = p_user_id;
  if not found then raise exception 'That person has not contributed to this event' using errcode = 'P0002'; end if;
end;
$$;

-- Who has contributed, with their email (visible to hosts only, like the member directory) and how many photos.
create function public.event_participants_directory(p_event_id uuid)
returns table (user_id uuid, email text, blocked boolean, photo_count bigint, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select e.workspace_id into ws from public.events e where e.id = p_event_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  return query
    select p.user_id, u.email::text, p.blocked,
           (select count(*) from public.gallery_creations c join public.gallery_folders f on f.id = c.folder_id
             where f.event_id = p_event_id and c.owner_id = p.user_id and c.contributed),
           p.created_at
    from public.event_participants p join auth.users u on u.id = p.user_id
    where p.event_id = p_event_id
    order by p.created_at;
end;
$$;

-- Makes a held photo visible. Declining a held photo is deleting it, which hosts can already do.
create function public.approve_event_photo(p_creation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select c.workspace_id into ws from public.gallery_creations c where c.id = p_creation_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  update public.gallery_creations c set review_status = 'approved' where c.id = p_creation_id;
end;
$$;

create function public.dismiss_photo_report(p_report_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select r.workspace_id into ws from public.creation_reports r where r.id = p_report_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  delete from public.creation_reports r where r.id = p_report_id;
end;
$$;

-- ---- Participant function (signed-in callers) ----

-- Flags a photo in this event for the host. Needs the contribute link's token and a signed-in account.
create function public.report_event_photo(p_token uuid, p_creation_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  c public.event_contributions%rowtype;
  clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into c from public.event_contributions x where x.token = p_token;
  if not found then raise exception 'This link is not valid' using errcode = 'P0002'; end if;
  if clean_reason is not null and char_length(clean_reason) > 300 then
    raise exception 'The reason must be 300 characters or fewer' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.gallery_creations g join public.gallery_folders f on f.id = g.folder_id
    where g.id = p_creation_id and f.event_id = c.event_id and g.review_status = 'approved'
  ) then
    raise exception 'That photo is not in this event' using errcode = 'P0002';
  end if;
  insert into public.creation_reports (creation_id, workspace_id, reporter_id, reason)
  values (p_creation_id, c.workspace_id, uid, clean_reason)
  on conflict (creation_id, reporter_id) do nothing;
end;
$$;

-- ---- Service-only functions: called by the event-contribution Edge Function after it has verified the caller ----
-- Each one runs as its owner, so the function needs only EXECUTE on them, never table privileges. The numbers that need a
-- deployment to change (per-account limit, ceiling, rates) are passed in from the function's settings.

-- Raised with a distinct SQLSTATE so the function can answer each refusal clearly:
--   ED001 switched off, ED002 expired, ED003 event archived, ED004 blocked, ED005 per-account limit, ED006 event full,
--   ED007 too fast for this account, ED008 too fast for this link, ED010 deleting not allowed. P0002: link not valid.
create function public.add_contribution(
  p_token uuid, p_user_id uuid, p_title text, p_template_id text, p_png_bytes bigint,
  p_max_per_account integer, p_cap_ceiling integer, p_account_rate_seconds integer, p_link_rate_per_minute integer
) returns table (creation_id uuid, workspace_id uuid, review_status text, png_path text, thumbnail_path text)
language plpgsql security definer set search_path = '' as $$
declare
  c public.event_contributions%rowtype;
  ev public.events%rowtype;
  folder uuid;
  new_id uuid := gen_random_uuid();
  new_status text;
  clean_title text := left(trim(coalesce(p_title, '')), 80);
begin
  select * into c from public.event_contributions x where x.token = p_token;
  if not found then raise exception 'This link is not valid' using errcode = 'P0002'; end if;
  -- One upload at a time per event, so two quick uploads cannot both slip under a cap.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('contribute:' || c.event_id::text));
  select * into c from public.event_contributions x where x.event_id = c.event_id;
  if not c.enabled then raise exception 'Photo sharing is switched off for this event' using errcode = 'ED001'; end if;
  if c.expires_at <= now() then raise exception 'This link has expired' using errcode = 'ED002'; end if;
  select * into ev from public.events e where e.id = c.event_id;
  if ev.status <> 'active' then raise exception 'This event is closed' using errcode = 'ED003'; end if;
  if exists (select 1 from public.event_participants p where p.event_id = c.event_id and p.user_id = p_user_id and p.blocked) then
    raise exception 'You cannot add photos to this event' using errcode = 'ED004';
  end if;
  select f.id into folder from public.gallery_folders f where f.event_id = c.event_id;
  if (select count(*) from public.gallery_creations g where g.folder_id = folder and g.owner_id = p_user_id and g.contributed) >= p_max_per_account then
    raise exception 'You have added the most photos allowed for this event' using errcode = 'ED005';
  end if;
  if (select count(*) from public.gallery_creations g where g.folder_id = folder and g.contributed) >= least(c.event_cap, p_cap_ceiling) then
    raise exception 'This event has reached its photo limit' using errcode = 'ED006';
  end if;
  if exists (select 1 from public.gallery_creations g where g.owner_id = p_user_id and g.contributed
             and g.created_at > clock_timestamp() - make_interval(secs => p_account_rate_seconds)) then
    raise exception 'Please wait a few seconds before adding another photo' using errcode = 'ED007';
  end if;
  if (select count(*) from public.gallery_creations g where g.folder_id = folder and g.contributed
      and g.created_at > clock_timestamp() - interval '1 minute') >= p_link_rate_per_minute then
    raise exception 'Many photos are arriving at once. Please try again in a minute.' using errcode = 'ED008';
  end if;

  new_status := case when c.approve_first then 'pending' else 'approved' end;
  insert into public.event_participants (event_id, user_id) values (c.event_id, p_user_id) on conflict do nothing;
  insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes, review_status, contributed, created_at)
  values (new_id, p_user_id, folder, coalesce(nullif(clean_title, ''), 'Photo'), left(coalesce(nullif(trim(p_template_id), ''), 'unknown'), 80),
          c.workspace_id::text || '/' || new_id::text || '.png', c.workspace_id::text || '/' || new_id::text || '-thumb.png',
          p_png_bytes, new_status, true, clock_timestamp());
  return query select new_id, c.workspace_id, new_status, c.workspace_id::text || '/' || new_id::text || '.png',
                      c.workspace_id::text || '/' || new_id::text || '-thumb.png';
end;
$$;

-- Removes a row whose files could not be stored, so a failed upload leaves nothing behind. Only the person's own contributed row.
create function public.abort_contribution(p_creation_id uuid, p_user_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.gallery_creations g where g.id = p_creation_id and g.owner_id = p_user_id and g.contributed;
$$;

-- Deletes the caller's own contributed photo when the host allows it. Returns the file paths for the function to remove.
create function public.delete_own_contribution(p_token uuid, p_user_id uuid, p_creation_id uuid)
returns table (png_path text, thumbnail_path text)
language plpgsql security definer set search_path = '' as $$
declare
  c public.event_contributions%rowtype;
begin
  select * into c from public.event_contributions x where x.token = p_token;
  if not found then raise exception 'This link is not valid' using errcode = 'P0002'; end if;
  if not exists (
    select 1 from public.gallery_creations g join public.gallery_folders f on f.id = g.folder_id
    where g.id = p_creation_id and f.event_id = c.event_id and g.owner_id = p_user_id and g.contributed
  ) then
    raise exception 'That photo is not yours in this event' using errcode = 'P0002';
  end if;
  if not c.participants_can_delete then
    raise exception 'The host has not allowed deleting photos for this event' using errcode = 'ED010';
  end if;
  return query
    with removed as (
      delete from public.gallery_creations g where g.id = p_creation_id and g.owner_id = p_user_id and g.contributed
      returning g.png_path as removed_png, g.thumbnail_path as removed_thumb
    )
    select r.removed_png, r.removed_thumb from removed r;
end;
$$;

-- What the contribute page needs. Null when the link is not valid. Counts and flags only; the function adds the
-- deployment-level limits and decides "full" and "account limit" with them.
create function public.contribution_info(p_token uuid, p_user_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.event_contributions%rowtype;
  ev public.events%rowtype;
  folder uuid;
  is_blocked boolean := false;
  info_state text;
  total_count bigint;
  my_count bigint := 0;
  view_token uuid;
begin
  select * into c from public.event_contributions x where x.token = p_token;
  if not found then return null; end if;
  select * into ev from public.events e where e.id = c.event_id;
  select f.id into folder from public.gallery_folders f where f.event_id = c.event_id;
  select count(*) into total_count from public.gallery_creations g where g.folder_id = folder and g.contributed;
  if p_user_id is not null then
    select count(*) into my_count from public.gallery_creations g where g.folder_id = folder and g.owner_id = p_user_id and g.contributed;
    select coalesce(bool_or(p.blocked), false) into is_blocked from public.event_participants p where p.event_id = c.event_id and p.user_id = p_user_id;
  end if;
  info_state := case when not c.enabled then 'disabled' when c.expires_at <= now() then 'expired'
                     when ev.status <> 'active' then 'archived' when is_blocked then 'blocked' else 'open' end;
  if c.visibility = 'link' then
    select s.token into view_token from public.gallery_shares s where s.folder_id = folder limit 1;
  end if;
  return jsonb_build_object(
    'event_name', ev.name, 'state', info_state, 'expires_at', c.expires_at, 'event_cap', c.event_cap,
    'contributed_total', total_count, 'my_count', my_count, 'visibility', c.visibility,
    'participants_can_delete', c.participants_can_delete, 'approve_first', c.approve_first,
    'view_token', view_token);
end;
$$;

-- The caller's own photos in this event, only where the host lets participants see them (own or link).
create function public.contribution_my_photos(p_token uuid, p_user_id uuid)
returns table (id uuid, title text, created_at timestamptz, review_status text, png_path text, thumbnail_path text)
language sql stable security definer set search_path = '' as $$
  select g.id, g.title, g.created_at, g.review_status, g.png_path, g.thumbnail_path
  from public.event_contributions c
  join public.gallery_folders f on f.event_id = c.event_id
  join public.gallery_creations g on g.folder_id = f.id
  where c.token = p_token and c.visibility in ('own', 'link') and g.owner_id = p_user_id and g.contributed
  order by g.created_at desc, g.id desc;
$$;

-- ---- Deleting contributed photos ----
-- Owners and admins (galleries.manage) delete anything, as before. A photo a participant contributed is deleted by its
-- contributor only through the function, when the host allows it, so a participant who later joins the team as an
-- operator cannot get around the host's setting. Operators still delete only the photos they saved themselves.
alter policy "members delete photos" on public.gallery_creations
  using (
    public.workspace_can(workspace_id, 'galleries.manage')
    or (owner_id = (select auth.uid()) and public.workspace_can(workspace_id, 'content.write') and not contributed)
  );

-- ---- Who may call what ----
revoke all on function
  public.set_event_contributions(uuid, boolean, integer, timestamptz, boolean, boolean, text),
  public.rotate_event_contribution_link(uuid), public.set_event_participant_blocked(uuid, uuid, boolean),
  public.event_participants_directory(uuid), public.approve_event_photo(uuid), public.dismiss_photo_report(uuid),
  public.report_event_photo(uuid, uuid, text),
  public.add_contribution(uuid, uuid, text, text, bigint, integer, integer, integer, integer),
  public.abort_contribution(uuid, uuid), public.delete_own_contribution(uuid, uuid, uuid),
  public.contribution_info(uuid, uuid), public.contribution_my_photos(uuid, uuid)
from public, anon, authenticated;
grant execute on function
  public.set_event_contributions(uuid, boolean, integer, timestamptz, boolean, boolean, text),
  public.rotate_event_contribution_link(uuid), public.set_event_participant_blocked(uuid, uuid, boolean),
  public.event_participants_directory(uuid), public.approve_event_photo(uuid), public.dismiss_photo_report(uuid),
  public.report_event_photo(uuid, uuid, text)
to authenticated;
-- The Edge Function calls these with the service role, after it has verified the caller's session.
grant execute on function
  public.add_contribution(uuid, uuid, text, text, bigint, integer, integer, integer, integer),
  public.abort_contribution(uuid, uuid), public.delete_own_contribution(uuid, uuid, uuid),
  public.contribution_info(uuid, uuid), public.contribution_my_photos(uuid, uuid)
to service_role;
