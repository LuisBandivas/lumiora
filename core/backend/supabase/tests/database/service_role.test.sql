-- The Edge Functions (shared-gallery, delete-account) read these tables with the service role. A hosted project once lacked
-- the privilege on gallery_shares, which made every share link fail with "permission denied", so it is pinned here.
-- Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

select is(has_table_privilege('service_role', 'public.gallery_shares', 'select'), true, 'the service role can read share links');
select is(has_table_privilege('service_role', 'public.gallery_creations', 'select'), true, 'photos');
select is(has_table_privilege('service_role', 'public.gallery_folders', 'select'), true, 'galleries');
select is(has_table_privilege('service_role', 'public.workspaces', 'select'), true, 'workspaces');
select is(has_table_privilege('service_role', 'public.workspace_members', 'select'), true, 'workspace members');
select is(has_table_privilege('service_role', 'public.workspace_settings', 'select'), true, 'branding settings');
select is(has_table_privilege('service_role', 'public.workspace_domains', 'select'), true, 'custom domains');
select is(has_table_privilege('service_role', 'public.events', 'select'), true, 'events');
select is(has_table_privilege('service_role', 'public.platform_settings', 'select'), true, 'platform settings');
select is(has_table_privilege('service_role', 'public.business_access_requests', 'select'), true, 'business access requests');
select is(has_table_privilege('service_role', 'public.business_access', 'select'), true, 'business access approvals');
select is(has_table_privilege('service_role', 'public.platform_admins', 'select'), true, 'platform administrators');

-- event-contribution reaches the database only through these functions, so it needs EXECUTE and no table privileges.
select is(has_function_privilege('service_role', 'public.add_contribution(uuid, uuid, text, text, bigint, integer, integer, integer, integer)', 'execute'), true, 'the service role can add a contribution');
select is(has_function_privilege('service_role', 'public.abort_contribution(uuid, uuid)', 'execute'), true, 'undo a contribution');
select is(has_function_privilege('service_role', 'public.delete_own_contribution(uuid, uuid, uuid)', 'execute'), true, 'delete a contributor''s own photo');
select is(has_function_privilege('service_role', 'public.contribution_info(uuid, uuid)', 'execute'), true, 'read the contribute page info');
select is(has_function_privilege('service_role', 'public.contribution_my_photos(uuid, uuid)', 'execute'), true, 'list a contributor''s own photos');

select * from finish();
rollback;
