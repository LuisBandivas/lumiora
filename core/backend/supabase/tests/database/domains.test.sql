-- Phase 8 (ADR 0001): verified custom domains. One subdomain per business workspace; only a trusted function marks it verified.
-- Written before the migration. Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(60);

-- O owns business B, A is its admin, N its operator, V its viewer. X owns another business, B2.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'o@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'a@example.test'),
  ('cccccccc-0000-0000-0000-000000000003', 'n@example.test'),
  ('dddddddd-0000-0000-0000-000000000004', 'v@example.test'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'x@example.test');
insert into public.workspaces (id, kind, name, created_by) values
  ('b0000000-0000-0000-0000-0000000000b1', 'business', 'Studio', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-0000000000b2', 'business', 'Other Studio', 'eeeeeeee-0000-0000-0000-000000000005');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'admin'),
  ('b0000000-0000-0000-0000-0000000000b1', 'cccccccc-0000-0000-0000-000000000003', 'operator'),
  ('b0000000-0000-0000-0000-0000000000b1', 'dddddddd-0000-0000-0000-000000000004', 'viewer'),
  ('b0000000-0000-0000-0000-0000000000b2', 'eeeeeeee-0000-0000-0000-000000000005', 'owner');

create function pg_temp.as_user(p_id uuid, p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;

-- ---- Structure ----
select has_table('public', 'workspace_domains', 'workspace domains exist');
select is((select relrowsecurity from pg_class where oid = 'public.workspace_domains'::regclass), true, 'row level security is on');
select is(has_table_privilege('anon', 'public.workspace_domains', 'select'), false, 'anonymous callers cannot read domains');
select is(has_table_privilege('authenticated', 'public.workspace_domains', 'insert,update,delete'), false, 'signed-in callers cannot write domains directly');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'workspace_domains'), 1, 'domains have one rule: owners and admins read');

-- ---- What counts as an allowed address (subdomains only, no reserved hosts) ----
select is(public.is_valid_custom_host('photos.studio.com'), true, 'a subdomain is allowed');
select is(public.is_valid_custom_host('gallery.my-studio.co.uk'), true, 'including multi-part suffixes and hyphens');
select is(public.is_valid_custom_host('studio.com'), false, 'an apex domain is not');
select is(public.is_valid_custom_host('Photos.Studio.com'), false, 'upper case is not (callers normalise first)');
select is(public.is_valid_custom_host('photos.vercel.app'), false, 'a Vercel address is not');
select is(public.is_valid_custom_host('a.photos.vercel.app'), false, 'nor a deeper Vercel address');
select is(public.is_valid_custom_host('photos.supabase.co'), false, 'nor a Supabase address');
select is(public.is_valid_custom_host('localhost'), false, 'localhost is not');
select is(public.is_valid_custom_host('photos.localhost'), false, 'nor a localhost subdomain');
select is(public.is_valid_custom_host('photos.studio.test'), false, 'nor a reserved test suffix');
select is(public.is_valid_custom_host('192.168.1.10'), false, 'an IP address is not');
select is(public.is_valid_custom_host('photos.studio.com/path'), false, 'a path is not');
select is(public.is_valid_custom_host('photos.studio.com:3000'), false, 'a port is not');
select is(public.is_valid_custom_host('photos..studio.com'), false, 'an empty label is not');
select is(public.is_valid_custom_host('-a.studio.com'), false, 'a label cannot start with a hyphen');
select is(public.is_valid_custom_host(' photos.studio.com'), false, 'spaces are not');
select is(public.is_valid_custom_host(null), false, 'nothing is not');

-- ---- The owner adds a domain ----
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'o@example.test');
select matches((select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b1', '  Photos.Studio.com ')), '^[0-9a-f]{32}$', 'adding a domain returns a 32-character challenge');
select is((select host from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), 'photos.studio.com', 'the host is stored trimmed and lower case');
select is((select status from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), 'pending', 'and starts pending');
select is((select verified_at from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), null, 'with no verification time');
select throws_ok($$select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b1', 'second.studio.com')$$, '23505', null, 'a workspace can have only one domain');
select throws_ok($$select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b1', 'studio.com')$$, '22023', null, 'an apex domain is refused with a clear error');
select throws_ok(format($$select public.add_workspace_domain(%L, 'photos.studio.com')$$, md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid), '22023', null, 'a personal workspace cannot have a domain');
select throws_ok($$select public.add_workspace_domain(gen_random_uuid(), 'x.studio.com')$$, '42501', null, 'an unknown workspace is refused');
select throws_ok($$insert into public.workspace_domains (workspace_id, host) values ('b0000000-0000-0000-0000-0000000000b2', 'direct.studio.com')$$, '42501', null, 'a direct insert is refused');
select throws_ok($$update public.workspace_domains set status = 'verified'$$, '42501', null, 'a person cannot mark their own domain verified');
select throws_ok($$delete from public.workspace_domains$$, '42501', null, 'or delete it directly');
select throws_ok($$select public.record_domain_check('b0000000-0000-0000-0000-0000000000b1', true, null)$$, '42501', null, 'nor call the trusted check function');

-- ---- Roles ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'a@example.test');
select is((select count(*)::int from public.workspace_domains), 1, 'an admin can read the domain');
select throws_ok($$select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b1', 'admin.studio.com')$$, '23505', null, 'and is held to the same one-domain limit');
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'n@example.test');
select is_empty($$select 1 from public.workspace_domains$$, 'an operator cannot read it');
select throws_ok($$select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b1', 'op.studio.com')$$, '42501', null, 'or add one');
select throws_ok($$select public.remove_workspace_domain('b0000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'or remove it');
reset role;
select pg_temp.as_user('dddddddd-0000-0000-0000-000000000004', 'v@example.test');
select is_empty($$select 1 from public.workspace_domains$$, 'a viewer cannot read it');
select throws_ok($$select public.remove_workspace_domain('b0000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'or remove it');

-- ---- Another business ----
reset role;
select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000005', 'x@example.test');
select is_empty($$select 1 from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'$$, 'X cannot read B''s domain');
select throws_ok($$select public.remove_workspace_domain('b0000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'or remove it');
select throws_ok($$select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b2', 'photos.studio.com')$$, '23505', null, 'and cannot claim the same address for their own workspace');
select lives_ok($$select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b2', 'gallery.other.com')$$, 'but can add their own');

-- ---- Anonymous callers ----
reset role;
set local role anon;
select throws_ok($$select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b1', 'anon.studio.com')$$, '42501', null, 'anonymous callers cannot add a domain');

-- ---- The trusted check function (service role only) ----
reset role;
set local role service_role;
select lives_ok($$select public.record_domain_check('b0000000-0000-0000-0000-0000000000b1', true, null)$$, 'the service role can record a successful check');
select is((select status from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), 'verified', 'the domain becomes verified');
select isnt((select verified_at from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), null, 'with a verification time');
select isnt((select last_checked_at from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), null, 'and a check time');
select lives_ok($$select public.record_domain_check('b0000000-0000-0000-0000-0000000000b1', false, 'The TXT record was not found')$$, 'a failed check can be recorded later');
select is((select status from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), 'pending', 'which takes the domain out of service');
select is((select verified_at from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), null, 'and clears the verification time');
select is((select last_error from public.workspace_domains where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), 'The TXT record was not found', 'and keeps the reason');

-- ---- Removing and cascading ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'a@example.test');
select lives_ok($$select public.remove_workspace_domain('b0000000-0000-0000-0000-0000000000b1')$$, 'an admin can remove the domain');
select is((select count(*)::int from public.workspace_domains), 0, 'it is gone');
reset role;
select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000005', 'x@example.test');
select lives_ok($$select public.remove_workspace_domain('b0000000-0000-0000-0000-0000000000b2')$$, 'X can remove their own');
select lives_ok($$select public.add_workspace_domain('b0000000-0000-0000-0000-0000000000b2', 'photos.studio.com')$$, 'and the freed address can then be claimed by someone else');
reset role;
select lives_ok($$delete from public.workspaces where id = 'b0000000-0000-0000-0000-0000000000b2'$$, 'a workspace can be deleted');
select is((select count(*)::int from public.workspace_domains), 0, 'and its domain goes with it');

select * from finish();
rollback;
