-- Phase 7 (ADR 0001): workspace branding, event welcome message, and the branding logo bucket.
-- Written before the migration. Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(65);

-- O owns business B, A is its admin, N its operator, V its viewer. X owns another business, B2, and is no one in B.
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
insert into public.events (id, workspace_id, name, created_by) values
  ('e0000000-0000-0000-0000-0000000000e1', 'b0000000-0000-0000-0000-0000000000b1', 'Wedding', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-0000000000e2', 'b0000000-0000-0000-0000-0000000000b2', 'Gala', 'eeeeeeee-0000-0000-0000-000000000005');

create function pg_temp.as_user(p_id uuid, p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;

-- ---- Structure ----
select has_table('public', 'workspace_settings', 'workspace settings exist');
select has_column('public', 'events', 'welcome_message', 'events can carry a welcome message');
select is((select public from storage.buckets where id = 'workspace-branding'), false, 'the branding bucket is private');
select is((select file_size_limit from storage.buckets where id = 'workspace-branding'), 1048576::bigint, 'with a 1 MB limit');
select is((select allowed_mime_types from storage.buckets where id = 'workspace-branding'), array['image/png', 'image/jpeg', 'image/webp'], 'and only raster image types (no SVG)');
select is((select relrowsecurity from pg_class where oid = 'public.workspace_settings'::regclass), true, 'row level security is on');
select is(has_table_privilege('anon', 'public.workspace_settings', 'select'), false, 'anonymous callers cannot read settings');
select is(has_table_privilege('authenticated', 'public.workspace_settings', 'insert,update,delete'), false, 'signed-in callers cannot write settings directly');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'workspace_settings'), 1, 'settings have one rule: members read');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and coalesce(qual, '') || coalesce(with_check, '') like '%workspace-branding%'), 4, 'the branding bucket has read, upload, replace and remove rules');

-- ---- The owner sets branding ----
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'o@example.test');
select lives_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#A26F65', '  Thanks for celebrating with us  ')$$, 'the owner can set branding');
select is((select accent from public.workspace_settings where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), '#a26f65', 'the colour is stored in lower case');
select is((select welcome from public.workspace_settings where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), 'Thanks for celebrating with us', 'the message is trimmed');
select throws_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', 'red', null)$$, '22023', null, 'a colour name is refused');
select throws_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#fff', null)$$, '22023', null, 'a short hex colour is refused');
select throws_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', 'url(javascript:1)', null)$$, '22023', null, 'CSS is refused');
select throws_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#12345g', null)$$, '22023', null, 'a non-hex colour is refused');
select throws_ok(format($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', null, %L)$$, repeat('x', 201)), '22023', null, 'a message over 200 characters is refused');
select lives_ok(format($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', null, %L)$$, repeat('x', 200)), 'a message of exactly 200 characters is accepted');
select lives_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#a26f65', '   ')$$, 'a blank message clears it');
select is((select welcome from public.workspace_settings where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), null, 'and the message is empty');
select lives_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', null, null)$$, 'a null colour clears it');
select is((select accent from public.workspace_settings where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), null, 'and the colour is empty');
select throws_ok(format($$select public.update_workspace_branding(%L, '#112233', null)$$, md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid), '22023', null, 'a personal workspace cannot have branding');
select throws_ok($$select public.update_workspace_branding(gen_random_uuid(), '#112233', null)$$, '42501', null, 'an unknown workspace is refused');

-- ---- Settings are written only through the functions ----
select throws_ok($$insert into public.workspace_settings (workspace_id, accent) values ('b0000000-0000-0000-0000-0000000000b2', '#000000')$$, '42501', null, 'a direct insert is refused');
select throws_ok($$update public.workspace_settings set accent = '#000000'$$, '42501', null, 'a direct update is refused');
select throws_ok($$delete from public.workspace_settings$$, '42501', null, 'a direct delete is refused');

-- ---- Logo flag ----
select lives_ok($$select public.set_workspace_logo('b0000000-0000-0000-0000-0000000000b1', true)$$, 'the owner can mark the logo as present');
select is((select logo_path from public.workspace_settings where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'), 'b0000000-0000-0000-0000-0000000000b1/logo', 'the logo path is fixed by the database');
select throws_ok(format($$select public.set_workspace_logo(%L, true)$$, md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid), '22023', null, 'a personal workspace cannot have a logo');

-- ---- Event welcome message ----
select lives_ok($$select public.set_event_message('e0000000-0000-0000-0000-0000000000e1', '  Welcome to the wedding  ')$$, 'the owner can set an event message');
select is((select welcome_message from public.events where id = 'e0000000-0000-0000-0000-0000000000e1'), 'Welcome to the wedding', 'it is trimmed');
select lives_ok($$select public.set_event_message('e0000000-0000-0000-0000-0000000000e1', '  ')$$, 'a blank message clears it');
select is((select welcome_message from public.events where id = 'e0000000-0000-0000-0000-0000000000e1'), null, 'and it is empty');
select throws_ok(format($$select public.set_event_message('e0000000-0000-0000-0000-0000000000e1', %L)$$, repeat('x', 201)), '22023', null, 'over 200 characters is refused');
select throws_ok($$select public.set_event_message('e0000000-0000-0000-0000-0000000000e2', 'Mine now')$$, '42501', null, 'an event in another business cannot be changed');

-- ---- Logo file in Storage ----
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('workspace-branding', 'b0000000-0000-0000-0000-0000000000b1/logo', 'aaaaaaaa-0000-0000-0000-000000000001')$$, 'the owner can upload the logo');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('workspace-branding', 'b0000000-0000-0000-0000-0000000000b1/other', 'aaaaaaaa-0000-0000-0000-000000000001')$$, '42501', null, 'but only under the fixed name');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('workspace-branding', 'b0000000-0000-0000-0000-0000000000b2/logo', 'aaaaaaaa-0000-0000-0000-000000000001')$$, '42501', null, 'and not into another business');
select lives_ok($$update storage.objects set metadata = '{"k":1}'::jsonb where bucket_id = 'workspace-branding' and name = 'b0000000-0000-0000-0000-0000000000b1/logo'$$, 'the owner can replace the logo');
select is((select metadata->>'k' from storage.objects where bucket_id = 'workspace-branding' and name = 'b0000000-0000-0000-0000-0000000000b1/logo'), '1', 'and the change is stored');

-- ---- An admin can brand and remove the logo ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'a@example.test');
select lives_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#336699', 'Hi')$$, 'an admin can set branding');
select lives_ok($$select public.set_event_message('e0000000-0000-0000-0000-0000000000e1', 'Hello')$$, 'and an event message');
-- Storage refuses direct deletes in SQL; removing the logo through the Storage API is covered by the API tests.
select lives_ok($$update storage.objects set metadata = '{"k":2}'::jsonb where bucket_id = 'workspace-branding' and name = 'b0000000-0000-0000-0000-0000000000b1/logo'$$, 'and replace the logo');
select is((select metadata->>'k' from storage.objects where bucket_id = 'workspace-branding' and name = 'b0000000-0000-0000-0000-0000000000b1/logo'), '2', 'and the change is stored');
reset role;

-- ---- An operator can read branding but not change it ----
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'n@example.test');
select throws_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#000000', null)$$, '42501', null, 'an operator cannot set branding');
select throws_ok($$select public.set_workspace_logo('b0000000-0000-0000-0000-0000000000b1', false)$$, '42501', null, 'or the logo flag');
select throws_ok($$select public.set_event_message('e0000000-0000-0000-0000-0000000000e1', 'No')$$, '42501', null, 'or an event message');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('workspace-branding', 'b0000000-0000-0000-0000-0000000000b1/logo', 'cccccccc-0000-0000-0000-000000000003')$$, '42501', null, 'or upload a logo');
select is((select count(*)::int from public.workspace_settings), 1, 'but can read the settings');
select is((select welcome_message from public.events where id = 'e0000000-0000-0000-0000-0000000000e1'), 'Hello', 'and the event message');
select is((select count(*)::int from storage.objects where bucket_id = 'workspace-branding'), 1, 'and the logo file');

-- ---- A viewer reads only ----
reset role;
select pg_temp.as_user('dddddddd-0000-0000-0000-000000000004', 'v@example.test');
select throws_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#000000', null)$$, '42501', null, 'a viewer cannot set branding');
select is((select count(*)::int from public.workspace_settings), 1, 'but can read the settings');

-- ---- A stranger to B (X owns B2) ----
reset role;
select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000005', 'x@example.test');
select is_empty($$select 1 from public.workspace_settings where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'$$, 'X cannot read B''s settings');
select is_empty($$select 1 from storage.objects where bucket_id = 'workspace-branding' and name like 'b0000000-0000-0000-0000-0000000000b1/%'$$, 'or B''s logo');
select throws_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#000000', null)$$, '42501', null, 'X cannot set B''s branding');
select throws_ok($$select public.set_event_message('e0000000-0000-0000-0000-0000000000e1', 'No')$$, '42501', null, 'or B''s event message');
select lives_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b2', '#445566', 'Gala night')$$, 'but X can brand their own business');
select is((select count(*)::int from public.workspace_settings), 1, 'and sees only their own settings');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('workspace-branding', 'b0000000-0000-0000-0000-0000000000b1/logo', 'eeeeeeee-0000-0000-0000-000000000005')$$, '42501', null, 'X cannot upload into B''s logo path');

-- ---- Anonymous callers ----
reset role;
set local role anon;
select throws_ok($$select public.update_workspace_branding('b0000000-0000-0000-0000-0000000000b1', '#000000', null)$$, '42501', null, 'anonymous callers cannot set branding');

-- ---- Settings follow the workspace ----
reset role;
select lives_ok($$delete from public.workspaces where id = 'b0000000-0000-0000-0000-0000000000b2'$$, 'a workspace can be deleted');
select is((select count(*)::int from public.workspace_settings where workspace_id = 'b0000000-0000-0000-0000-0000000000b2'), 0, 'and its settings go with it');

select * from finish();
rollback;
