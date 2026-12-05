-- Phase 5: business events, event galleries, workspace-based photos and storage.
-- Written before the migration (red first). Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(92);

-- A owner, B admin, C operator, D viewer, E outsider.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@example.test'),
  ('dddddddd-0000-0000-0000-000000000004', 'd@example.test'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'e@example.test');
insert into public.workspaces (id, kind, name, created_by)
  values ('b0000000-0000-0000-0000-0000000000b1', 'business', 'Studio', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'admin'),
  ('b0000000-0000-0000-0000-0000000000b1', 'cccccccc-0000-0000-0000-000000000003', 'operator'),
  ('b0000000-0000-0000-0000-0000000000b1', 'dddddddd-0000-0000-0000-000000000004', 'viewer');
select set_config('t.ws', 'b0000000-0000-0000-0000-0000000000b1', true);

create function pg_temp.as_user(p_id uuid, p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;

-- ---- Schema shape ----
select has_table('public', 'events', 'events table exists');
select col_not_null('public', 'gallery_folders', 'workspace_id', 'folders always have a workspace');
select col_not_null('public', 'gallery_creations', 'workspace_id', 'creations always have a workspace');
select col_not_null('public', 'gallery_shares', 'workspace_id', 'shares always have a workspace');
select col_not_null('public', 'custom_assets', 'workspace_id', 'custom assets always have a workspace');

-- ---- Creating events (A owner) ----
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select set_config('t.ev', public.create_event(current_setting('t.ws')::uuid, 'Smith Wedding', date '2026-12-12', 'Smith family')::text, true);
select isnt(current_setting('t.ev', true), null, 'an owner can create an event');
select is((select name from public.events where id = current_setting('t.ev')::uuid), 'Smith Wedding', 'the event keeps its name');
select is((select status from public.events where id = current_setting('t.ev')::uuid), 'active', 'new events are active');
select is((select client_name from public.events where id = current_setting('t.ev')::uuid), 'Smith family', 'the client name is stored');
select is((select count(*)::int from public.gallery_folders where event_id = current_setting('t.ev')::uuid), 1, 'an event has exactly one gallery');
select set_config('t.fo', (select id::text from public.gallery_folders where event_id = current_setting('t.ev')::uuid), true);
select is((select name from public.gallery_folders where id = current_setting('t.fo')::uuid), 'Smith Wedding', 'the gallery is named after the event');
select is((select workspace_id from public.gallery_folders where id = current_setting('t.fo')::uuid), current_setting('t.ws')::uuid, 'the gallery belongs to the business workspace');
select set_config('t.ev2', public.create_event(current_setting('t.ws')::uuid, 'Old Event', null, null)::text, true);
select set_config('t.fo2', (select id::text from public.gallery_folders where event_id = current_setting('t.ev2')::uuid), true);
select lives_ok(format($$select public.set_event_status(%L, 'archived')$$, current_setting('t.ev2')), 'an owner can archive an event');
select is((select status from public.events where id = current_setting('t.ev2')::uuid), 'archived', 'the event is archived');

select throws_ok(format($$select public.create_event(%L, '   ', null, null)$$, current_setting('t.ws')), '22023', null, 'a blank event name is rejected');
select throws_ok(format($$select public.create_event(%L, %L, null, null)$$, current_setting('t.ws'), repeat('x', 61)), '22023', null, 'an event name over 60 characters is rejected');
select throws_ok(format($$select public.create_event(%L, 'Ok', null, %L)$$, current_setting('t.ws'), repeat('x', 81)), '22023', null, 'a client name over 80 characters is rejected');
select throws_ok(format($$select public.set_event_status(%L, 'deleted')$$, current_setting('t.ev')), '22023', null, 'an unknown event status is rejected');
select throws_ok($$select public.create_event(md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'x', null, null)$$, '22023', null, 'a personal workspace cannot have events');

-- ---- Admin manages; operator and viewer do not ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok(format($$select public.create_event(%L, 'Corporate Night', null, null)$$, current_setting('t.ws')), 'an admin can create an event');
select lives_ok(format($$select public.update_event(%L, 'Smith Wedding 2', date '2026-12-13', 'Smith')$$, current_setting('t.ev')), 'an admin can update an event');
select is((select name from public.gallery_folders where id = current_setting('t.fo')::uuid), 'Smith Wedding 2', 'renaming an event renames its gallery');
select is((select event_date from public.events where id = current_setting('t.ev')::uuid), date '2026-12-13', 'the date changed');
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select throws_ok(format($$select public.create_event(%L, 'x', null, null)$$, current_setting('t.ws')), '42501', null, 'an operator cannot create events');
select throws_ok(format($$select public.update_event(%L, 'x', null, null)$$, current_setting('t.ev')), '42501', null, 'an operator cannot update events');
select throws_ok(format($$select public.set_event_status(%L, 'archived')$$, current_setting('t.ev')), '42501', null, 'an operator cannot archive events');
select throws_ok(format($$select public.delete_event(%L)$$, current_setting('t.ev')), '42501', null, 'an operator cannot delete events');
reset role;
select pg_temp.as_user('dddddddd-0000-0000-0000-000000000004', 'd@example.test');
select throws_ok(format($$select public.create_event(%L, 'x', null, null)$$, current_setting('t.ws')), '42501', null, 'a viewer cannot create events');
select is((select count(*)::int from public.events), 3, 'a viewer can read the events');
reset role;
select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000005', 'e@example.test');
select is_empty($$select id from public.events$$, 'an outsider sees no events');
select is_empty($$select id from public.gallery_folders where event_id is not null$$, 'an outsider sees no event galleries');
select throws_ok(format($$select public.create_event(%L, 'x', null, null)$$, current_setting('t.ws')), '42501', null, 'an outsider cannot create events');
select throws_ok(format($$select public.update_event(%L, 'x', null, null)$$, current_setting('t.ev')), '42501', null, 'an outsider cannot update events');

-- ---- Business photos: operator uploads ----
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select lives_ok(format($$insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c1000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000003', %L, 'Photo 1', 'x', %L, %L, 10)$$,
  current_setting('t.fo'), current_setting('t.ws') || '/c1.png', current_setting('t.ws') || '/c1-t.png'), 'an operator can save a photo into an active event');
select is((select workspace_id from public.gallery_creations where id = 'c1000000-0000-0000-0000-000000000001'), current_setting('t.ws')::uuid,
  'the photo belongs to the business workspace');
select throws_ok(format($$insert into public.gallery_creations (owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('cccccccc-0000-0000-0000-000000000003', %L, 'Late', 'x', %L, %L, 10)$$,
  current_setting('t.fo2'), current_setting('t.ws') || '/late.png', current_setting('t.ws') || '/late-t.png'), '42501', null, 'photos cannot be saved into an archived event');
select throws_ok(format($$insert into public.gallery_creations (owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('aaaaaaaa-0000-0000-0000-000000000001', %L, 'Spoof', 'x', %L, %L, 10)$$,
  current_setting('t.fo'), current_setting('t.ws') || '/spoof.png', current_setting('t.ws') || '/spoof-t.png'), '42501', null, 'an operator cannot save a photo as someone else');
select throws_ok(format($$insert into public.gallery_creations (owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('cccccccc-0000-0000-0000-000000000003', 'Loose', 'x', %L, %L, 10)$$,
  current_setting('t.ws') || '/loose.png', current_setting('t.ws') || '/loose-t.png'), '23514', null, 'a business path cannot be used for a personal photo');
select is((select count(*)::int from public.gallery_page()), 0, 'My gallery does not list business photos');
select is((public.gallery_overview()->>'total')::int, 0, 'My gallery counts do not include business photos');
select is((select count(*)::int from public.event_gallery_page(current_setting('t.ev')::uuid)), 1, 'the event gallery lists the photo');

-- Personal use is unchanged for the same person.
select lives_ok($$insert into public.gallery_folders (id, owner_id, name) values ('f0000000-0000-0000-0000-0000000000c1', 'cccccccc-0000-0000-0000-000000000003', 'My folder')$$,
  'an operator can still create a personal folder');
select lives_ok($$insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c2000000-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-0000000000c1', 'Mine', 'x',
          'cccccccc-0000-0000-0000-000000000003/m.png', 'cccccccc-0000-0000-0000-000000000003/m-t.png', 10)$$,
  'and a personal photo');
select is((select count(*)::int from public.gallery_page()), 1, 'My gallery shows only the personal photo');
select throws_ok(format($$update public.gallery_creations set folder_id = %L where id = 'c2000000-0000-0000-0000-000000000002'$$, current_setting('t.fo')),
  '42501', null, 'a personal photo cannot be moved into an event gallery');

-- ---- Others read; viewers and outsiders cannot write ----
reset role;
select pg_temp.as_user('dddddddd-0000-0000-0000-000000000004', 'd@example.test');
select is((select count(*)::int from public.gallery_creations where workspace_id = current_setting('t.ws')::uuid), 1, 'a viewer can read business photos');
select is((select count(*)::int from public.event_gallery_page(current_setting('t.ev')::uuid)), 1, 'a viewer can list the event gallery');
select throws_ok(format($$insert into public.gallery_creations (owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('dddddddd-0000-0000-0000-000000000004', %L, 'V', 'x', %L, %L, 10)$$, current_setting('t.fo'), current_setting('t.ws') || '/v.png', current_setting('t.ws') || '/v-t.png'),
  '42501', null, 'a viewer cannot save photos');
reset role;
select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000005', 'e@example.test');
select is_empty($$select id from public.gallery_creations where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'$$, 'an outsider cannot read business photos');
select is((select count(*)::int from public.event_gallery_page(current_setting('t.ev')::uuid)), 0, 'an outsider gets an empty event gallery');
select throws_ok(format($$insert into public.gallery_creations (owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('eeeeeeee-0000-0000-0000-000000000005', %L, 'X', 'x', %L, %L, 10)$$, current_setting('t.fo'), current_setting('t.ws') || '/x.png', current_setting('t.ws') || '/x-t.png'),
  '42501', null, 'an outsider cannot save photos');

-- ---- Deleting and editing photos ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok(format($$insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c3000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', %L, 'Photo 3', 'x', %L, %L, 10)$$,
  current_setting('t.fo'), current_setting('t.ws') || '/c3.png', current_setting('t.ws') || '/c3-t.png'), 'an admin can save a photo');
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select is_empty($$delete from public.gallery_creations where id = 'c3000000-0000-0000-0000-000000000003' returning id$$, 'an operator cannot delete someone else''s photo');
select is_empty($$update public.gallery_creations set title = 'Hacked' where id = 'c3000000-0000-0000-0000-000000000003' returning id$$, 'an operator cannot edit a business photo');
select lives_ok($$delete from public.gallery_creations where id = 'c1000000-0000-0000-0000-000000000001'$$, 'an operator can delete their own photo');
select is_empty($$select id from public.gallery_creations where id = 'c1000000-0000-0000-0000-000000000001'$$, 'the operator''s own photo is gone');
reset role;
select pg_temp.as_user('dddddddd-0000-0000-0000-000000000004', 'd@example.test');
select is_empty($$delete from public.gallery_creations where id = 'c3000000-0000-0000-0000-000000000003' returning id$$, 'a viewer cannot delete photos');

-- ---- Sharing (admins and owners only) ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok(format($$insert into public.gallery_shares (token, owner_id, folder_id) values ('d0000000-0000-0000-0000-0000000000d1', 'bbbbbbbb-0000-0000-0000-000000000002', %L)$$, current_setting('t.fo')),
  'an admin can share an event gallery');
select is((select workspace_id from public.gallery_shares where token = 'd0000000-0000-0000-0000-0000000000d1'), current_setting('t.ws')::uuid, 'the share belongs to the business workspace');
select lives_ok($$insert into public.gallery_shares (token, owner_id, creation_id) values ('d0000000-0000-0000-0000-0000000000d2', 'bbbbbbbb-0000-0000-0000-000000000002', 'c3000000-0000-0000-0000-000000000003')$$,
  'an admin can share one business photo');
select is((select count(*)::int from public.gallery_shares), 2, 'an admin lists the workspace shares');
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select is_empty($$select token from public.gallery_shares$$, 'an operator cannot see business shares');
select throws_ok(format($$insert into public.gallery_shares (owner_id, folder_id) values ('cccccccc-0000-0000-0000-000000000003', %L)$$, current_setting('t.fo2')),
  '42501', null, 'an operator cannot create business shares');
select is_empty($$delete from public.gallery_shares returning token$$, 'an operator cannot revoke business shares');
reset role;
select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000005', 'e@example.test');
select is_empty($$select token from public.gallery_shares$$, 'an outsider cannot see business shares');
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok($$delete from public.gallery_shares where token = 'd0000000-0000-0000-0000-0000000000d2'$$, 'an admin can revoke a share');

-- ---- Storage: workspace-based access ----
reset role;
insert into storage.objects (bucket_id, name, owner_id)
  values ('gallery-private', 'b0000000-0000-0000-0000-0000000000b1/fixture.png', 'cccccccc-0000-0000-0000-000000000003');
select pg_temp.as_user('dddddddd-0000-0000-0000-000000000004', 'd@example.test');
select is((select count(*)::int from storage.objects where bucket_id = 'gallery-private' and name like 'b0000000-0000-0000-0000-0000000000b1/%'), 1, 'a viewer can read business files');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', 'b0000000-0000-0000-0000-0000000000b1/c3.png', 'dddddddd-0000-0000-0000-000000000004')$$,
  '42501', null, 'a viewer cannot upload business files');
reset role;
select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000005', 'e@example.test');
select is_empty($$select name from storage.objects where bucket_id = 'gallery-private' and name like 'b0000000-0000-0000-0000-0000000000b1/%'$$, 'an outsider cannot read business files');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', 'b0000000-0000-0000-0000-0000000000b1/e.png', 'eeeeeeee-0000-0000-0000-000000000005')$$,
  '42501', null, 'an outsider cannot upload business files');
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', 'b0000000-0000-0000-0000-0000000000b1/norow.png', 'cccccccc-0000-0000-0000-000000000003')$$,
  '42501', null, 'an operator cannot upload a file with no matching photo row');
reset role;
insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c5000000-0000-0000-0000-000000000005', 'cccccccc-0000-0000-0000-000000000003', current_setting('t.fo')::uuid, 'Photo 5', 'x',
          'b0000000-0000-0000-0000-0000000000b1/c5.png', 'b0000000-0000-0000-0000-0000000000b1/c5-t.png', 10);
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', 'b0000000-0000-0000-0000-0000000000b1/c5.png', 'cccccccc-0000-0000-0000-000000000003')$$,
  'an operator can upload the file for their own photo row');
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', 'b0000000-0000-0000-0000-0000000000b1/c3.png', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  'an admin can upload the file for their own photo row');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('gallery-private', 'b0000000-0000-0000-0000-0000000000b1/c5.png', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  '42501', null, 'a file cannot be uploaded for someone else''s photo row');

-- ---- Limits ----
reset role;
delete from public.gallery_creations where workspace_id = 'b0000000-0000-0000-0000-0000000000b1';
-- The business limit is a platform setting (2,000 by default). Lower it to a number that is neither the default nor the old
-- fixed 500, so the test stays small and fails if the trigger stops reading the setting.
update public.platform_settings set value = 40 where key = 'workspace_photo_limit';
select set_config('t.fo_limit', current_setting('t.fo'), true);
insert into public.gallery_creations (owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
select 'cccccccc-0000-0000-0000-000000000003', current_setting('t.fo_limit')::uuid, 'n' || i, 'x',
       'b0000000-0000-0000-0000-0000000000b1/l' || i || '.png', 'b0000000-0000-0000-0000-0000000000b1/l' || i || '-t.png', 1
from generate_series(1, 40) as i;
select throws_ok(format($$insert into public.gallery_creations (owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('cccccccc-0000-0000-0000-000000000003', %L, 'over', 'x', %L, %L, 1)$$, current_setting('t.fo'), current_setting('t.ws') || '/over.png', current_setting('t.ws') || '/over-t.png'),
  'P0001', 'Workspace limit of 40 photos reached', 'a business photo over the configured limit is rejected');
select lives_ok($$insert into public.gallery_creations (owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('cccccccc-0000-0000-0000-000000000003', 'personal again', 'x', 'cccccccc-0000-0000-0000-000000000003/p1.png', 'cccccccc-0000-0000-0000-000000000003/p1-t.png', 1)$$,
  'business photos do not count against the personal limit');

-- ---- Deleting events and workspaces ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select throws_ok(format($$select public.delete_event(%L)$$, current_setting('t.ev')), '55006', null, 'an event with photos cannot be deleted');
reset role;
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select throws_ok(format($$select public.delete_business_workspace(%L)$$, current_setting('t.ws')), '55006', null, 'a workspace with photos cannot be deleted');
reset role;
delete from public.gallery_creations where workspace_id = 'b0000000-0000-0000-0000-0000000000b1';
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok(format($$select public.delete_event(%L)$$, current_setting('t.ev')), 'an emptied event can be deleted');
select is_empty(format($$select id from public.gallery_folders where id = %L$$, current_setting('t.fo')), 'deleting an event deletes its gallery');

-- ---- Removed members lose access to their old uploads ----
reset role;
insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c4000000-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000003', current_setting('t.fo2')::uuid, 'Old upload', 'x',
          'b0000000-0000-0000-0000-0000000000b1/c4.png', 'b0000000-0000-0000-0000-0000000000b1/c4-t.png', 1);
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok(format($$select public.remove_workspace_member(%L, 'cccccccc-0000-0000-0000-000000000003')$$, current_setting('t.ws')), 'an admin removes the operator');
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select is_empty($$select id from public.gallery_creations where id = 'c4000000-0000-0000-0000-000000000004'$$, 'a removed member can no longer read their old business photo');
select is_empty($$delete from public.gallery_creations where id = 'c4000000-0000-0000-0000-000000000004' returning id$$, 'or delete it');
select is_empty($$select name from storage.objects where bucket_id = 'gallery-private' and name like 'b0000000-0000-0000-0000-0000000000b1/%'$$, 'or read the business files');

-- ---- Account deletion ----
reset role;
select throws_ok($$delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, '55006', null, 'an account that owns a business workspace cannot be deleted');
insert into public.workspaces (id, kind, name, created_by) values ('b0000000-0000-0000-0000-0000000000b2', 'business', 'Second', 'eeeeeeee-0000-0000-0000-000000000005');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-0000-0000-0000000000b2', 'dddddddd-0000-0000-0000-000000000004', 'owner'),
  ('b0000000-0000-0000-0000-0000000000b2', 'eeeeeeee-0000-0000-0000-000000000005', 'admin');
delete from auth.users where id = 'eeeeeeee-0000-0000-0000-000000000005';
select is((select count(*)::int from public.workspaces where id = 'b0000000-0000-0000-0000-0000000000b2'), 1, 'deleting a workspace''s creator does not delete the workspace');
select is((select created_by from public.workspaces where id = 'b0000000-0000-0000-0000-0000000000b2'), null, 'its creator is cleared');
delete from auth.users where id = 'cccccccc-0000-0000-0000-000000000003';
select is((select owner_id from public.gallery_creations where id = 'c4000000-0000-0000-0000-000000000004'), 'aaaaaaaa-0000-0000-0000-000000000001'::uuid,
  'business photos survive an uploader''s account deletion and pass to the workspace owner');
select is_empty($$select id from public.workspaces where created_by = 'cccccccc-0000-0000-0000-000000000003'$$, 'the deleted account''s personal workspace is gone');
select is_empty($$select id from public.gallery_creations where id = 'c2000000-0000-0000-0000-000000000002'$$, 'and their personal photos');

-- ---- Workspace deletion once empty ----
delete from public.gallery_creations where workspace_id = 'b0000000-0000-0000-0000-0000000000b1';
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select lives_ok(format($$select public.delete_business_workspace(%L)$$, current_setting('t.ws')), 'an emptied workspace can be deleted');
reset role;
select is_empty($$select id from public.events where workspace_id = 'b0000000-0000-0000-0000-0000000000b1'$$, 'its events are gone');

select * from finish();
rollback;
