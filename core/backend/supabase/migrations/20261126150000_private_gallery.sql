-- Private gallery. Run in the Supabase SQL editor or through the migration CLI.
create table public.gallery_folders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.gallery_creations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid,
  title text not null check (char_length(trim(title)) between 1 and 80),
  template_id text not null,
  png_path text not null unique,
  thumbnail_path text not null unique,
  png_bytes integer not null check (png_bytes > 0 and png_bytes <= 26214400),
  created_at timestamptz not null default now(),
  foreign key (folder_id, owner_id) references public.gallery_folders(id, owner_id) on delete set null (folder_id),
  check (png_path like owner_id::text || '/%'),
  check (thumbnail_path like owner_id::text || '/%')
);

create index gallery_folders_owner_idx on public.gallery_folders(owner_id, created_at desc);
create index gallery_creations_owner_idx on public.gallery_creations(owner_id, created_at desc);
create index gallery_creations_folder_idx on public.gallery_creations(folder_id);

create function public.check_gallery_creation_limit() returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(new.owner_id::text));
  if (select count(*) from public.gallery_creations where owner_id = new.owner_id) >= 25 then
    raise exception 'Gallery limit of 25 creations reached';
  end if;
  return new;
end;
$$;
create trigger gallery_creation_limit before insert on public.gallery_creations
  for each row execute function public.check_gallery_creation_limit();

grant select, insert, update, delete on public.gallery_folders to authenticated;
grant select, insert, update, delete on public.gallery_creations to authenticated;

alter table public.gallery_folders enable row level security;
alter table public.gallery_creations enable row level security;

create policy "owners manage folders" on public.gallery_folders for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owners manage creations" on public.gallery_creations for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('gallery-private', 'gallery-private', false, 26214400, array['image/png'])
on conflict (id) do update set public = false, file_size_limit = 26214400,
  allowed_mime_types = array['image/png'];

create policy "owners upload gallery files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gallery-private'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and exists (
      select 1 from public.gallery_creations c
      where c.owner_id = (select auth.uid())
        and (c.png_path = name or c.thumbnail_path = name)
    )
  );
create policy "owners read gallery files" on storage.objects for select to authenticated
  using (bucket_id = 'gallery-private' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "owners remove gallery files" on storage.objects for delete to authenticated
  using (bucket_id = 'gallery-private' and (storage.foldername(name))[1] = (select auth.uid()::text));
