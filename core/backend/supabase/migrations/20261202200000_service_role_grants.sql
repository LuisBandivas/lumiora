-- Fix: the Edge Functions read these tables with the service role, and a hosted project can lack that privilege
-- (share links failed with "permission denied for table gallery_shares"). Grant it explicitly instead of relying on the
-- project's default privileges. Additive and idempotent: a project that already has the grants is unchanged. The service
-- role already bypasses row level security, and the browser roles (anon, authenticated) gain nothing.
--   shared-gallery: gallery_shares, gallery_creations, gallery_folders, workspaces, workspace_settings, workspace_domains, events
--   delete-account: workspace_members, workspaces
grant select on
  public.gallery_shares,
  public.gallery_creations,
  public.gallery_folders,
  public.workspaces,
  public.workspace_members,
  public.workspace_settings,
  public.workspace_domains,
  public.events
to service_role;
