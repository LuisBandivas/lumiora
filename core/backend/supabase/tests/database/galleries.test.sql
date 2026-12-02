-- Phase 6: one membership-based rule set for personal and business galleries.
-- Most assertions pin personal behaviour that must NOT change; the policy inventory proves the rules were unified.
-- Written before the migration. Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

-- P and Q have only personal workspaces. O owns a business; N is its operator.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'p@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'q@example.test'),
  ('cccccccc-0000-0000-0000-000000000003', 'o@example.test'),
  ('dddddddd-0000-0000-0000-000000000004', 'n@example.test');
insert into public.workspaces (id, kind, name, created_by)
  values ('b0000000-0000-0000-0000-0000000000b1', 'business', 'Studio', 'cccccccc-0000-0000-0000-000000000003');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-0000-0000-0000000000b1', 'cccccccc-0000-0000-0000-000000000003', 'owner'),
  ('b0000000-0000-0000-0000-0000000000b1', 'dddddddd-0000-0000-0000-000000000004', 'operator');
-- An event gallery in the business workspace (as the event functions would create it).
insert into public.events (id, workspace_id, name, created_by)
  values ('e0000000-0000-0000-0000-0000000000e1', 'b0000000-0000-0000-0000-0000000000b1', 'Wedding', 'cccccccc-0000-0000-0000-000000000003');
insert into public.gallery_folders (id, owner_id, name, workspace_id, event_id)
  values ('f0000000-0000-0000-0000-0000000000e1', 'cccccccc-0000-0000-0000-000000000003', 'Wedding', 'b0000000-0000-0000-0000-0000000000b1', 'e0000000-0000-0000-0000-0000000000e1');

-- A business photo saved by the operator, to prove that not even the owner can edit it directly.
insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c9000000-0000-0000-0000-000000000009', 'dddddddd-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-0000000000e1', 'Booth photo', 'x',
          'b0000000-0000-0000-0000-0000000000b1/c9.png', 'b0000000-0000-0000-0000-0000000000b1/c9-t.png', 10);

create function pg_temp.as_user(p_id uuid, p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;

-- ---- Personal behaviour that must not change (P) ----
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'p@example.test');
select lives_ok($$insert into public.gallery_folders (id, owner_id, name) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Holidays')$$, 'P can create a folder');
select is((select workspace_id from public.gallery_folders where id = 'f1000000-0000-0000-0000-000000000001'), md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'the folder is in P''s personal workspace');
select lives_ok($$update public.gallery_folders set name = 'Holidays 2026' where id = 'f1000000-0000-0000-0000-000000000001'$$, 'P can rename a folder');
select lives_ok(format($$insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'Workspace path', 'x', %L, %L, 10)$$,
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid::text || '/c1.png', md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid::text || '/c1-t.png'),
  'P can save a photo whose files live under the personal workspace id');
select lives_ok($$insert into public.gallery_creations (id, owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Legacy path', 'x',
          'aaaaaaaa-0000-0000-0000-000000000001/c2.png', 'aaaaaaaa-0000-0000-0000-000000000001/c2-t.png', 10)$$,
  'P can still save a photo with a legacy user-id path');
select is((select count(*)::int from public.gallery_page()), 2, 'My gallery lists both');
select is((public.gallery_overview()->>'total')::int, 2, 'the overview counts both');
select lives_ok($$update public.gallery_creations set folder_id = 'f1000000-0000-0000-0000-000000000001' where id = 'c2000000-0000-0000-0000-000000000002'$$, 'P can move a photo into their folder');
select lives_ok($$update public.gallery_creations set folder_id = null where id = 'c2000000-0000-0000-0000-000000000002'$$, 'and out of it');
select throws_ok($$update public.gallery_creations set folder_id = 'f0000000-0000-0000-0000-0000000000e1' where id = 'c2000000-0000-0000-0000-000000000002'$$, '42501', null, 'P cannot move a photo into a business event gallery');
select throws_ok($$update public.gallery_creations set owner_id = 'bbbbbbbb-0000-0000-0000-000000000002' where id = 'c2000000-0000-0000-0000-000000000002'$$, '42501', null, 'P cannot hand a photo to someone else');
select lives_ok($$update public.gallery_creations set workspace_id = 'b0000000-0000-0000-0000-0000000000b1' where id = 'c2000000-0000-0000-0000-000000000002'$$, 'P can try to change a photo''s workspace');
select is((select workspace_id from public.gallery_creations where id = 'c2000000-0000-0000-0000-000000000002'), md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'the database keeps it in the personal workspace');
select lives_ok($$insert into public.gallery_shares (token, owner_id, folder_id) values ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001')$$, 'P can share a folder');
select lives_ok($$insert into public.gallery_shares (token, owner_id, creation_id) values ('d2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001')$$, 'P can share one photo');
select is((select count(*)::int from public.gallery_shares), 2, 'P lists their shares');
select lives_ok($$delete from public.gallery_shares where token = 'd2000000-0000-0000-0000-000000000002'$$, 'P can stop sharing');
select is((select count(*)::int from public.gallery_shares), 1, 'and it is gone');

-- ---- Isolation between two personal users ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'q@example.test');
select is_empty($$select id from public.gallery_creations$$, 'Q sees none of P''s photos');
select is_empty($$select id from public.gallery_folders$$, 'or folders');
select is_empty($$select token from public.gallery_shares$$, 'or shares');
select throws_ok($$insert into public.gallery_shares (owner_id, creation_id) values ('bbbbbbbb-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001')$$, '42501', null, 'Q cannot share P''s photo');
select is_empty($$delete from public.gallery_creations returning id$$, 'Q cannot delete P''s photos');
select is_empty($$update public.gallery_folders set name = 'x' returning id$$, 'Q cannot rename P''s folders');
select throws_ok($$insert into public.gallery_creations (owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 't', 'x', 'bbbbbbbb-0000-0000-0000-000000000002/z.png', 'bbbbbbbb-0000-0000-0000-000000000002/z-t.png', 1)$$,
  '42501', null, 'Q cannot put a photo into P''s folder');

-- ---- A client cannot create a loose folder inside a business workspace (O owns one) ----
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'o@example.test');
select lives_ok($$insert into public.gallery_folders (id, owner_id, name, workspace_id) values ('f2000000-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000003', 'Loose', 'b0000000-0000-0000-0000-0000000000b1')$$,
  'an owner can try to create a folder in a business workspace');
select is((select workspace_id from public.gallery_folders where id = 'f2000000-0000-0000-0000-000000000002'), md5('workspace:personal:cccccccc-0000-0000-0000-000000000003')::uuid, 'it lands in their personal workspace instead');
select is_empty($$update public.gallery_creations set title = 'Edited by the owner' where id = 'c9000000-0000-0000-0000-000000000009' returning id$$, 'a business photo cannot be edited, even by the workspace owner');
select is_empty($$update public.gallery_creations set folder_id = null where id = 'c9000000-0000-0000-0000-000000000009' returning id$$, 'or moved');
select is((select count(*)::int from public.gallery_creations where id = 'c9000000-0000-0000-0000-000000000009'), 1, 'but the owner can read it');
select is_empty($$update public.gallery_folders set name = 'Renamed by hand' where id = 'f0000000-0000-0000-0000-0000000000e1' returning id$$, 'event galleries cannot be edited directly, even by the owner');
select is_empty($$delete from public.gallery_folders where id = 'f0000000-0000-0000-0000-0000000000e1' returning id$$, 'or deleted directly');

-- ---- Storage: personal files under the personal workspace id use the shared rules ----
reset role;
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'p@example.test');
select lives_ok(format($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', %L, 'aaaaaaaa-0000-0000-0000-000000000001')$$, md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid::text || '/c1.png'),
  'P can upload the file for a photo row under the personal workspace id');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', %L, 'aaaaaaaa-0000-0000-0000-000000000001')$$, md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid::text || '/no-row.png'),
  '42501', null, 'but not a file with no photo row');
select is((select count(*)::int from storage.objects where bucket_id = 'gallery-private' and name = md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid::text || '/c1.png'), 1, 'P can read it');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', 'aaaaaaaa-0000-0000-0000-000000000001/c2.png', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
  'P can still upload a legacy user-id file');
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'q@example.test');
select is_empty($$select name from storage.objects where bucket_id = 'gallery-private'$$, 'Q cannot read either of P''s files');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', %L, 'bbbbbbbb-0000-0000-0000-000000000002')$$, md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid::text || '/q.png'),
  '42501', null, 'Q cannot upload into P''s personal workspace prefix');

-- ---- The rules were unified ----
reset role;
select is_empty($$select policyname from pg_policies where schemaname = 'public' and policyname in ('owners manage personal folders', 'owners manage personal creations', 'owners manage personal shares', 'managers manage business shares', 'members read business photos')$$,
  'the separate personal and business policies are gone');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'gallery_folders'), 2, 'folders have one read rule and one personal-management rule');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'gallery_creations'), 4, 'photos have read, save, update and delete rules');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'gallery_shares'), 1, 'shares have one rule');

-- ---- Helper (last, so a missing function cannot hide the checks above) ----
select is(public.is_business_workspace('b0000000-0000-0000-0000-0000000000b1'), true, 'a business workspace is recognised');
select is(public.is_business_workspace(md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid), false, 'a personal workspace is not');
select is(public.is_business_workspace(gen_random_uuid()), false, 'an unknown workspace is not');
set local role anon;
select throws_ok($$select public.is_business_workspace(gen_random_uuid())$$, '42501', null, 'anonymous callers cannot use the helper');

select * from finish();
rollback;
