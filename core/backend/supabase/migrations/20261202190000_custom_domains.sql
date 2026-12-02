-- Phase 8 (ADR 0001): verified custom domains. Additive: one table, one helper, three functions.
-- A domain changes only the host a client link is served from. Authorization stays with the share token (see the
-- shared-gallery function). A person can add and remove their domain, but only the trusted verify-domain function,
-- using the service role, can mark it verified.

-- Subdomains of a registered name only: at least three lower-case labels, an alphabetic suffix, and none of the
-- hosts Ephemora or its providers serve themselves.
create function public.is_valid_custom_host(p_host text) returns boolean
language sql immutable set search_path = '' as $$
  select p_host is not null
    and char_length(p_host) <= 253
    and p_host ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z]{2,63}$'
    and p_host !~ '(^|\.)(vercel\.app|vercel\.dev|supabase\.co|supabase\.in|localhost|local|internal|invalid|example|test)$';
$$;

create table public.workspace_domains (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  host text not null unique check (public.is_valid_custom_host(host)),
  challenge text not null default replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'pending' check (status in ('pending', 'verified')),
  verified_at timestamptz,
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

-- Owners and admins read their own workspace's domain (it includes the challenge they must publish in DNS).
revoke all on public.workspace_domains from anon, authenticated;
grant select on public.workspace_domains to authenticated;
alter table public.workspace_domains enable row level security;
create policy "managers read domains" on public.workspace_domains for select to authenticated
  using (public.workspace_can(workspace_id, 'branding.manage'));

create function public.add_workspace_domain(p_workspace_id uuid, p_host text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  clean text := lower(trim(coalesce(p_host, '')));
  new_challenge text;
begin
  perform public._workspace_guard(p_workspace_id, 'branding.manage');
  if not public.is_valid_custom_host(clean) then
    raise exception 'Use a subdomain you control, such as photos.yourstudio.com' using errcode = '22023';
  end if;
  if exists (select 1 from public.workspace_domains where workspace_id = p_workspace_id) then
    raise exception 'This workspace already has a custom domain. Remove it first.' using errcode = '23505';
  end if;
  begin
    insert into public.workspace_domains (workspace_id, host) values (p_workspace_id, clean) returning challenge into new_challenge;
  exception when unique_violation then
    raise exception 'That address is already in use' using errcode = '23505';
  end;
  return new_challenge;
end;
$$;

create function public.remove_workspace_domain(p_workspace_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._workspace_guard(p_workspace_id, 'branding.manage');
  delete from public.workspace_domains where workspace_id = p_workspace_id;
end;
$$;

-- Called only by the verify-domain Edge Function after it has checked DNS. A failed check takes the domain out of service.
create function public.record_domain_check(p_workspace_id uuid, p_verified boolean, p_error text) returns void
language sql security definer set search_path = '' as $$
  update public.workspace_domains
  set status = case when p_verified then 'verified' else 'pending' end,
      verified_at = case when p_verified then coalesce(verified_at, now()) else null end,
      last_checked_at = now(),
      last_error = case when p_verified then null else p_error end
  where workspace_id = p_workspace_id;
$$;

revoke all on function public.add_workspace_domain(uuid, text) from public, anon;
revoke all on function public.remove_workspace_domain(uuid) from public, anon;
revoke all on function public.record_domain_check(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.is_valid_custom_host(text) from public;
grant execute on function public.add_workspace_domain(uuid, text) to authenticated;
grant execute on function public.remove_workspace_domain(uuid) to authenticated;
grant execute on function public.record_domain_check(uuid, boolean, text) to service_role;
grant execute on function public.is_valid_custom_host(text) to anon, authenticated, service_role;
