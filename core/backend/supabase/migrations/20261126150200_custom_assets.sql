-- Account-owned backgrounds and stickers used in Customize.
create table public.custom_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('background', 'sticker')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  path text not null unique,
  mime_type text not null check (mime_type in ('image/png', 'image/webp')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 5242880),
  created_at timestamptz not null default now(),
  check (path like owner_id::text || '/%')
);
create index custom_assets_owner_idx on public.custom_assets(owner_id, created_at desc);
alter table public.custom_assets enable row level security;
grant select, insert, delete on public.custom_assets to authenticated;
create policy "owners manage custom assets" on public.custom_assets for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('custom-assets', 'custom-assets', false, 5242880, array['image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/png', 'image/webp'];
create policy "owners upload custom assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'custom-assets' and (storage.foldername(name))[1] = (select auth.uid()::text)
    and exists (select 1 from public.custom_assets a where a.owner_id = (select auth.uid()) and a.path = name));
create policy "owners read custom assets" on storage.objects for select to authenticated
  using (bucket_id = 'custom-assets' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "owners remove custom assets" on storage.objects for delete to authenticated
  using (bucket_id = 'custom-assets' and (storage.foldername(name))[1] = (select auth.uid()::text));
