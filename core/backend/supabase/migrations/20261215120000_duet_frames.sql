-- Duet frames: a two-slot frame made by two signed-in people. The first person fills their half and shares a link; the
-- second person opens it, fills the other half and completes the frame. Everything goes through the `duet-frame` Edge
-- Function, which checks the caller's session and writes with the service role. No table or Storage policy is opened to
-- browser roles, so a half photo is only ever served to the two people it belongs to (or, while the frame is still open,
-- to the signed-in person who holds the link).
-- Additive: new table and bucket only; nothing existing changes.

create table public.duet_frames (
  id uuid primary key default gen_random_uuid(),
  -- The share capability. Whoever holds it and is signed in can complete an open frame (first person to do so wins).
  token uuid not null unique default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  partner_id uuid references auth.users(id) on delete cascade,
  template_id text not null check (char_length(template_id) between 1 and 80),
  -- Look shared with the partner: frame colour, filter, caption and caption font only.
  edits jsonb not null default '{}'::jsonb check (pg_column_size(edits) <= 4096),
  status text not null default 'open' check (status in ('open', 'completed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check ((status = 'open' and partner_id is null and completed_at is null)
      or (status = 'completed' and partner_id is not null and completed_at is not null and partner_id <> owner_id))
);
create index duet_frames_owner_idx on public.duet_frames (owner_id, created_at desc);
create index duet_frames_partner_idx on public.duet_frames (partner_id) where partner_id is not null;

alter table public.duet_frames enable row level security;
revoke all on public.duet_frames from anon, authenticated;
grant select, insert, update, delete on public.duet_frames to service_role;

-- Private bucket for the halves and the finished frame. No policies: only the service role reaches it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('duet-private', 'duet-private', false, 26214400, array['image/png'])
on conflict (id) do update set public = false, file_size_limit = 26214400, allowed_mime_types = array['image/png'];
