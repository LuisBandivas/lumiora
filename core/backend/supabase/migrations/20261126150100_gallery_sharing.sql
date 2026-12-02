-- Opaque, revocable links. Public readers use the shared-gallery Edge Function.
alter table public.gallery_creations add constraint gallery_creations_id_owner_unique unique (id, owner_id);

create table public.gallery_shares (
  token uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  creation_id uuid,
  folder_id uuid,
  created_at timestamptz not null default now(),
  check ((creation_id is null) <> (folder_id is null)),
  foreign key (creation_id, owner_id) references public.gallery_creations(id, owner_id) on delete cascade,
  foreign key (folder_id, owner_id) references public.gallery_folders(id, owner_id) on delete cascade,
  unique (creation_id),
  unique (folder_id)
);
create index gallery_shares_owner_idx on public.gallery_shares(owner_id);
alter table public.gallery_shares enable row level security;
grant select, insert, delete on public.gallery_shares to authenticated;
create policy "owners manage shares" on public.gallery_shares for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
