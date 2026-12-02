-- Phase 6 (ADR 0001): one membership-based rule set for personal and business galleries.
-- Personal behaviour is unchanged: a person owns their personal workspace, so membership gives them every right
-- the old owner-based rules did. owner_id now only records who saved a photo.
-- What still differs: a business gallery exists only as an event gallery (created by create_event), and a business
-- photo can enter only an active event. Personal galleries and photos stay free-form.
-- Legacy storage rules for <user_id>/ files are untouched; the business-file rules from Phase 5 already accept
-- <workspace_id>/ paths for any workspace member, including a personal workspace.

create function public.is_business_workspace(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspaces w where w.id = p_workspace_id and w.kind = 'business');
$$;
revoke all on function public.is_business_workspace(uuid) from public, anon;
grant execute on function public.is_business_workspace(uuid) to authenticated;

-- ---- Galleries (gallery_folders) ----
drop policy "owners manage personal folders" on public.gallery_folders;
drop policy "members read event galleries" on public.gallery_folders;

create policy "members read galleries" on public.gallery_folders for select to authenticated
  using (public.workspace_can(workspace_id, 'content.read'));
-- Event galleries (event_id set) are created and renamed only through the event functions.
create policy "members manage personal galleries" on public.gallery_folders for all to authenticated
  using (event_id is null and not public.is_business_workspace(workspace_id)
         and public.workspace_can(workspace_id, 'galleries.manage'))
  with check (owner_id = (select auth.uid()) and event_id is null and not public.is_business_workspace(workspace_id)
              and public.workspace_can(workspace_id, 'galleries.manage'));

-- ---- Photos (gallery_creations) ----
drop policy "owners manage personal creations" on public.gallery_creations;
drop policy "members read business photos" on public.gallery_creations;
drop policy "members save into active events" on public.gallery_creations;
drop policy "members delete business photos" on public.gallery_creations;

create policy "members read photos" on public.gallery_creations for select to authenticated
  using (public.workspace_can(workspace_id, 'content.read'));
create policy "members save photos" on public.gallery_creations for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and public.workspace_can(workspace_id, 'content.write')
    and (
      not public.is_business_workspace(workspace_id)
      or exists (
        select 1 from public.gallery_folders f join public.events e on e.id = f.event_id
        where f.id = folder_id and e.status = 'active'
      )
    )
  );
-- Moving or editing is a personal-gallery feature; business photos are saved, read and deleted only.
create policy "members update personal photos" on public.gallery_creations for update to authenticated
  using (not public.is_business_workspace(workspace_id) and public.workspace_can(workspace_id, 'galleries.manage'))
  with check (owner_id = (select auth.uid()) and not public.is_business_workspace(workspace_id)
              and public.workspace_can(workspace_id, 'galleries.manage'));
create policy "members delete photos" on public.gallery_creations for delete to authenticated
  using (
    public.workspace_can(workspace_id, 'galleries.manage')
    or (owner_id = (select auth.uid()) and public.workspace_can(workspace_id, 'content.write'))
  );

-- ---- Share links (gallery_shares) ----
drop policy "owners manage personal shares" on public.gallery_shares;
drop policy "managers manage business shares" on public.gallery_shares;

create policy "managers manage shares" on public.gallery_shares for all to authenticated
  using (public.workspace_can(workspace_id, 'galleries.manage'))
  with check (owner_id = (select auth.uid()) and public.workspace_can(workspace_id, 'galleries.manage'));
