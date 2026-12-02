-- Phase 7 (ADR 0001): business branding for client share pages. Additive: one table, one column, one bucket, three functions.
-- Layering: event message, then workspace default, then Ephemora default. Personal workspaces have no branding.

create table public.workspace_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  accent text check (accent is null or accent ~ '^#[0-9a-f]{6}$'),
  welcome text check (welcome is null or char_length(welcome) between 1 and 200),
  logo_path text,
  updated_at timestamptz not null default now(),
  constraint workspace_settings_logo_path_check check (logo_path is null or logo_path = workspace_id::text || '/logo')
);

alter table public.events add column welcome_message text
  check (welcome_message is null or char_length(welcome_message) between 1 and 200);

-- Members can read; every write goes through the functions below.
revoke all on public.workspace_settings from anon, authenticated;
grant select on public.workspace_settings to authenticated;
alter table public.workspace_settings enable row level security;
create policy "members read settings" on public.workspace_settings for select to authenticated
  using (public.workspace_can(workspace_id, 'content.read'));

-- ---- Logo bucket: private, one fixed file name per workspace, raster images only ----
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('workspace-branding', 'workspace-branding', false, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "members read branding files" on storage.objects for select to authenticated
  using (bucket_id = 'workspace-branding'
         and public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'content.read'));
create policy "managers upload branding files" on storage.objects for insert to authenticated
  with check (bucket_id = 'workspace-branding'
              and name = (storage.foldername(name))[1] || '/logo'
              and public.is_business_workspace(public.safe_uuid((storage.foldername(name))[1]))
              and public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'branding.manage'));
create policy "managers replace branding files" on storage.objects for update to authenticated
  using (bucket_id = 'workspace-branding'
         and public.is_business_workspace(public.safe_uuid((storage.foldername(name))[1]))
         and public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'branding.manage'))
  with check (bucket_id = 'workspace-branding'
              and name = (storage.foldername(name))[1] || '/logo'
              and public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'branding.manage'));
create policy "managers remove branding files" on storage.objects for delete to authenticated
  using (bucket_id = 'workspace-branding'
         and public.workspace_can(public.safe_uuid((storage.foldername(name))[1]), 'branding.manage'));

-- ---- Functions ----
create function public.update_workspace_branding(p_workspace_id uuid, p_accent text, p_welcome text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  clean_accent text := nullif(lower(trim(coalesce(p_accent, ''))), '');
  clean_welcome text := nullif(trim(coalesce(p_welcome, '')), '');
begin
  perform public._workspace_guard(p_workspace_id, 'branding.manage');
  if clean_accent is not null and clean_accent !~ '^#[0-9a-f]{6}$' then
    raise exception 'Colour must look like #a26f65' using errcode = '22023';
  end if;
  if clean_welcome is not null and char_length(clean_welcome) > 200 then
    raise exception 'The welcome message must be 200 characters or fewer' using errcode = '22023';
  end if;
  insert into public.workspace_settings (workspace_id, accent, welcome)
  values (p_workspace_id, clean_accent, clean_welcome)
  on conflict (workspace_id) do update set accent = excluded.accent, welcome = excluded.welcome, updated_at = now();
end;
$$;

-- Records whether the logo file exists. The file itself is uploaded to Storage under <workspace_id>/logo.
create function public.set_workspace_logo(p_workspace_id uuid, p_present boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._workspace_guard(p_workspace_id, 'branding.manage');
  insert into public.workspace_settings (workspace_id, logo_path)
  values (p_workspace_id, case when p_present then p_workspace_id::text || '/logo' end)
  on conflict (workspace_id) do update set logo_path = excluded.logo_path, updated_at = now();
end;
$$;

create function public.set_event_message(p_event_id uuid, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  clean text := nullif(trim(coalesce(p_message, '')), '');
begin
  select e.workspace_id into ws from public.events e where e.id = p_event_id;
  if ws is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform public._workspace_guard(ws, 'events.manage');
  if clean is not null and char_length(clean) > 200 then
    raise exception 'The welcome message must be 200 characters or fewer' using errcode = '22023';
  end if;
  update public.events set welcome_message = clean where id = p_event_id;
end;
$$;

revoke all on function public.update_workspace_branding(uuid, text, text) from public, anon;
revoke all on function public.set_workspace_logo(uuid, boolean) from public, anon;
revoke all on function public.set_event_message(uuid, text) from public, anon;
grant execute on function public.update_workspace_branding(uuid, text, text) to authenticated;
grant execute on function public.set_workspace_logo(uuid, boolean) to authenticated;
grant execute on function public.set_event_message(uuid, text) to authenticated;
