-- The Edge Functions (shared-gallery, delete-account) read these tables with the service role. A hosted project once lacked
-- the privilege on gallery_shares, which made every share link fail with "permission denied", so it is pinned here.
-- Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

select is(has_table_privilege('service_role', 'public.gallery_shares', 'select'), true, 'the service role can read share links');
select is(has_table_privilege('service_role', 'public.gallery_creations', 'select'), true, 'photos');
select is(has_table_privilege('service_role', 'public.gallery_folders', 'select'), true, 'galleries');
select is(has_table_privilege('service_role', 'public.workspaces', 'select'), true, 'workspaces');
select is(has_table_privilege('service_role', 'public.workspace_members', 'select'), true, 'workspace members');
select is(has_table_privilege('service_role', 'public.workspace_settings', 'select'), true, 'branding settings');
select is(has_table_privilege('service_role', 'public.workspace_domains', 'select'), true, 'custom domains');
select is(has_table_privilege('service_role', 'public.events', 'select'), true, 'events');
select is(has_table_privilege('service_role', 'public.platform_settings', 'select'), true, 'platform settings');

select * from finish();
rollback;
