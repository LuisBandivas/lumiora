-- Gallery read path: keyset pagination, server-side counts and search.
-- Both functions are SECURITY INVOKER, so the existing owner-only RLS policies still apply;
-- the explicit owner_id predicate lets Postgres use the composite indexes below.

-- Serves "all", per-folder and "unfiled" listings in newest-first order with a stable tiebreaker.
create index if not exists gallery_creations_owner_created_idx
  on public.gallery_creations (owner_id, created_at desc, id desc);
create index if not exists gallery_creations_owner_folder_created_idx
  on public.gallery_creations (owner_id, folder_id, created_at desc, id desc);

-- One round-trip for the sidebar: totals plus a count per folder.
create or replace function public.gallery_overview() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'total', (select count(*) from public.gallery_creations c where c.owner_id = (select auth.uid())),
    'unfiled', (select count(*) from public.gallery_creations c
                where c.owner_id = (select auth.uid()) and c.folder_id is null),
    'folders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'name', f.name, 'created_at', f.created_at,
        'count', (select count(*) from public.gallery_creations c
                  where c.owner_id = f.owner_id and c.folder_id = f.id)
      ) order by f.created_at)
      from public.gallery_folders f where f.owner_id = (select auth.uid())
    ), '[]'::jsonb)
  );
$$;

-- Keyset page: pass the last row's (created_at, id) as the cursor to get the next page.
-- p_folder_id null + p_unfiled false = everything; p_unfiled true = creations without a folder.
create or replace function public.gallery_page(
  p_folder_id uuid default null,
  p_unfiled boolean default false,
  p_search text default null,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 24
) returns setof public.gallery_creations
language sql stable security invoker set search_path = '' as $$
  select c.*
  from public.gallery_creations c
  where c.owner_id = (select auth.uid())
    and (p_folder_id is null or c.folder_id = p_folder_id)
    and (not p_unfiled or c.folder_id is null)
    and (p_search is null or btrim(p_search) = '' or c.title ilike
         '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%')
    and (p_before_at is null or (c.created_at, c.id) < (p_before_at, p_before_id))
  order by c.created_at desc, c.id desc
  limit greatest(1, least(coalesce(p_limit, 24), 61));
$$;

revoke all on function public.gallery_overview() from public, anon;
revoke all on function public.gallery_page(uuid, boolean, text, timestamptz, uuid, integer) from public, anon;
grant execute on function public.gallery_overview() to authenticated;
grant execute on function public.gallery_page(uuid, boolean, text, timestamptz, uuid, integer) to authenticated;
