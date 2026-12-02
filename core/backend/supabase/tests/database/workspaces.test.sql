-- Phase 3: personal workspaces, membership, backfill, and workspace_id on gallery tables.
-- Written before the migration (red first). Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

select has_table('public', 'workspaces', 'workspaces table exists');
select has_table('public', 'workspace_members', 'workspace_members table exists');

-- Fixtures: inserting an auth user must create that user's personal workspace.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@example.test');

-- ---- Personal workspace creation ----
select is((select count(*)::int from public.workspaces where created_by = 'aaaaaaaa-0000-0000-0000-000000000001' and kind = 'personal'),
  1, 'a new user gets exactly one personal workspace');
select is((select role from public.workspace_members
           where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'
             and workspace_id = md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid),
  'owner', 'the user is the owner of their personal workspace');
select is((select id from public.workspaces where created_by = 'aaaaaaaa-0000-0000-0000-000000000001' and kind = 'personal'),
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'the personal workspace id is deterministic');

-- ---- Backfill ----
select is(public.backfill_personal_workspaces(), 0, 'backfill is a no-op when every user already has one');
delete from public.workspaces where created_by = 'bbbbbbbb-0000-0000-0000-000000000002';
select is(public.backfill_personal_workspaces(), 1, 'backfill recreates a missing personal workspace');
select is((select id from public.workspaces where created_by = 'bbbbbbbb-0000-0000-0000-000000000002'),
  md5('workspace:personal:bbbbbbbb-0000-0000-0000-000000000002')::uuid, 'the backfilled id matches the deterministic id');
select is((select role from public.workspace_members where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'),
  'owner', 'the backfilled user is made owner');

-- ---- Constraints ----
select throws_ok(
  $$insert into public.workspace_members (workspace_id, user_id, role)
    values (md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'cccccccc-0000-0000-0000-000000000003', 'boss')$$,
  '23514', null, 'an unknown role is rejected');
select throws_ok(
  $$insert into public.workspace_members (workspace_id, user_id, role)
    values (md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'cccccccc-0000-0000-0000-000000000003', 'owner')$$,
  '23505', null, 'a workspace cannot have a second owner');
select throws_ok(
  $$insert into public.workspaces (kind, name, created_by)
    values ('personal', 'Second', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
  '23505', null, 'a user cannot have a second personal workspace');
select throws_ok(
  $$insert into public.workspaces (kind, name, created_by)
    values ('studio', 'x', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
  '23514', null, 'an unknown workspace kind is rejected');
select lives_ok(
  $$insert into public.workspace_members (workspace_id, user_id, role)
    values (md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'cccccccc-0000-0000-0000-000000000003', 'viewer')$$,
  'a user can be a non-owner member of another workspace (multi-workspace membership)');
delete from public.workspace_members
  where workspace_id = md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid and user_id = 'cccccccc-0000-0000-0000-000000000003';

-- ---- workspace_id on gallery tables is set by the database ----
insert into public.gallery_folders (id, owner_id, name)
  values ('f0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'A folder');
insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000a',
          'A pic', 'x', 'aaaaaaaa-0000-0000-0000-000000000001/one.png', 'aaaaaaaa-0000-0000-0000-000000000001/one-t.png', 10);
insert into public.gallery_shares (token, owner_id, creation_id)
  values ('d0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000a');
insert into public.custom_assets (id, owner_id, kind, name, path, mime_type, byte_size)
  values ('e0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'sticker', 's',
          'aaaaaaaa-0000-0000-0000-000000000001/s.png', 'image/png', 10);

select is((select workspace_id from public.gallery_folders where id = 'f0000000-0000-0000-0000-00000000000a'),
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'a folder gets its owner''s personal workspace');
select is((select workspace_id from public.gallery_creations where id = 'c0000000-0000-0000-0000-00000000000a'),
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'a creation gets its owner''s personal workspace');
select is((select workspace_id from public.gallery_shares where token = 'd0000000-0000-0000-0000-00000000000a'),
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'a share gets its owner''s personal workspace');
select is((select workspace_id from public.custom_assets where id = 'e0000000-0000-0000-0000-00000000000a'),
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'a custom asset gets its owner''s personal workspace');

-- ---- Deleting a user removes their workspaces ----
delete from auth.users where id = 'cccccccc-0000-0000-0000-000000000003';
select is_empty($$select id from public.workspaces where created_by = 'cccccccc-0000-0000-0000-000000000003'$$,
  'deleting a user deletes their workspaces');

-- ---- Act as user B ----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);

select is((select count(*)::int from public.workspaces), 1, 'B sees exactly one workspace');
select is_empty($$select id from public.workspaces where created_by = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'B cannot see A''s workspace');
select is_empty($$select user_id from public.workspace_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'B cannot see A''s membership');
select throws_ok($$insert into public.workspaces (kind, name, created_by) values ('personal', 'x', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  '42501', null, 'B cannot create workspaces directly');
select throws_ok(
  $$insert into public.workspace_members (workspace_id, user_id, role)
    values (md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'bbbbbbbb-0000-0000-0000-000000000002', 'admin')$$,
  '42501', null, 'B cannot add themselves to A''s workspace');
select throws_ok($$update public.workspaces set name = 'pwned'$$, '42501', null, 'B cannot rename workspaces');
select throws_ok($$delete from public.workspace_members$$, '42501', null, 'B cannot remove members');
select is(public.workspace_role(md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid), null, 'B has no role in A''s workspace');
select is(public.is_workspace_member(md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid), false, 'B is not a member of A''s workspace');
select is(public.workspace_role(md5('workspace:personal:bbbbbbbb-0000-0000-0000-000000000002')::uuid), 'owner', 'B owns their personal workspace');
select throws_ok($$select public.backfill_personal_workspaces()$$, '42501', null, 'clients cannot run the backfill');

-- ---- Act as user A: cannot spoof workspace_id ----
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.gallery_folders (id, owner_id, name, workspace_id)
    values ('f0000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001', 'Spoof',
            md5('workspace:personal:bbbbbbbb-0000-0000-0000-000000000002')::uuid)$$,
  'A can insert a folder that names another workspace');
select is((select workspace_id from public.gallery_folders where id = 'f0000000-0000-0000-0000-00000000000b'),
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'a client-supplied workspace_id is replaced with the owner''s own');
select lives_ok(
  $$update public.gallery_folders set workspace_id = md5('workspace:personal:bbbbbbbb-0000-0000-0000-000000000002')::uuid
    where id = 'f0000000-0000-0000-0000-00000000000b'$$,
  'A can attempt to move a folder to another workspace');
select is((select workspace_id from public.gallery_folders where id = 'f0000000-0000-0000-0000-00000000000b'),
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'an update cannot move a row into another workspace');

-- ---- Act as anonymous ----
reset role;
set local role anon;
select throws_ok($$select id from public.workspaces$$, '42501', null, 'anon cannot read workspaces');
select throws_ok($$select public.is_workspace_member(gen_random_uuid())$$, '42501', null, 'anon cannot call is_workspace_member');

select * from finish();
rollback;
