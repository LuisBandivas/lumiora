-- Event contributions (ADR 0003): host settings, the contribute link, the service-only upload functions and their refusals.
-- Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(76);

-- A owner, B admin, C operator (the team); U and V are signed-in participants who are not on the team; W never contributes.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@example.test'),
  ('11111111-0000-0000-0000-000000000001', 'u@example.test'),
  ('22222222-0000-0000-0000-000000000002', 'v@example.test'),
  ('33333333-0000-0000-0000-000000000003', 'w@example.test');
insert into public.workspaces (id, kind, name, created_by)
  values ('b0000000-0000-0000-0000-0000000000b1', 'business', 'Studio', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'admin'),
  ('b0000000-0000-0000-0000-0000000000b1', 'cccccccc-0000-0000-0000-000000000003', 'operator');
select set_config('t.ws', 'b0000000-0000-0000-0000-0000000000b1', true);

create function pg_temp.as_user(p_id uuid, p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;
-- The Edge Function's call, with generous limits unless a test narrows one: token, user, per account, ceiling, account seconds, link per minute.
create function pg_temp.add(p_token text, p_user uuid, p_per_account int default 10, p_ceiling int default 500, p_account_secs int default 0, p_link_rate int default 1000)
returns uuid language sql as $$
  select creation_id from public.add_contribution(p_token::uuid, p_user, 'Me at the party', 'tpl-1', 68, p_per_account, p_ceiling, p_account_secs, p_link_rate);
$$;

select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select set_config('t.ev', public.create_event(current_setting('t.ws')::uuid, 'Smith Wedding', date '2026-12-12', null)::text, true);
select set_config('t.fo', (select id::text from public.gallery_folders where event_id = current_setting('t.ev')::uuid), true);

-- ---- Who may change the settings ----
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select throws_ok(format($$select public.set_event_contributions(%L, true)$$, current_setting('t.ev')), '42501', null, 'an operator cannot switch contributions on');
select pg_temp.as_user('11111111-0000-0000-0000-000000000001', 'u@example.test');
select throws_ok(format($$select public.set_event_contributions(%L, true)$$, current_setting('t.ev')), '42501', null, 'a non-member cannot switch contributions on');
select throws_ok(format($$select public.rotate_event_contribution_link(%L)$$, current_setting('t.ev')), '42501', null, 'a non-member cannot rotate the link');
select is((select count(*)::int from public.event_contributions), 0, 'a non-member sees no contribution settings');

-- ---- Defaults and validation (A owner) ----
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select set_config('t.tok', public.set_event_contributions(current_setting('t.ev')::uuid, false)::text, true);
select isnt(current_setting('t.tok', true), null, 'an owner can set up contributions and gets a link token');
select is((select enabled from public.event_contributions where event_id = current_setting('t.ev')::uuid), false, 'it starts switched off');
select is((select event_cap from public.event_contributions where event_id = current_setting('t.ev')::uuid), 200, 'the cap defaults to the platform setting');
select is((select expires_at from public.event_contributions where event_id = current_setting('t.ev')::uuid), timestamptz '2026-12-20 00:00:00+00',
  'the expiry defaults to the event date plus seven days, to the end of that day');
select is((select visibility from public.event_contributions where event_id = current_setting('t.ev')::uuid), 'team', 'only the team sees photos by default');
select is((select participants_can_delete from public.event_contributions where event_id = current_setting('t.ev')::uuid), false, 'participants cannot delete by default');
select is((select approve_first from public.event_contributions where event_id = current_setting('t.ev')::uuid), false, 'photos are not held by default');
select throws_ok(format($$select public.set_event_contributions(%L, true, 0)$$, current_setting('t.ev')), '22023', null, 'a cap of zero is rejected');
select throws_ok(format($$select public.set_event_contributions(%L, true, 10001)$$, current_setting('t.ev')), '22023', null, 'a cap above the database limit is rejected');
select throws_ok(format($$select public.set_event_contributions(%L, true, null, null, null, null, 'everyone')$$, current_setting('t.ev')), '22023', null, 'an unknown visibility is rejected');
select throws_ok(format($$select public.set_event_contributions(%L, true, null, now() - interval '1 hour')$$, current_setting('t.ev')), '22023', null, 'switching on with an expiry in the past is rejected');
select throws_ok(format($$select public.set_event_contributions(%L, null)$$, current_setting('t.ev')), '22023', null, 'on or off must be said');
select is(public.set_event_contributions(current_setting('t.ev')::uuid, false, 2, now() + interval '30 days', false, false, 'own')::text, current_setting('t.tok'),
  'editing settings keeps the same link');
select is((select event_cap from public.event_contributions where event_id = current_setting('t.ev')::uuid), 2, 'the cap can be edited');
select is((select visibility from public.event_contributions where event_id = current_setting('t.ev')::uuid), 'own', 'visibility can be edited');
select is((select count(*)::int from public.event_contributions where event_id = current_setting('t.ev')::uuid), 1, 'there is one settings row per event');
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok(format($$select public.set_event_contributions(%L, false)$$, current_setting('t.ev')), 'an admin can edit settings');
select is((select count(*)::int from public.event_contributions), 1, 'an admin can read the settings');
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select is((select count(*)::int from public.event_contributions), 0, 'an operator cannot read the settings or the link');

-- ---- Uploads: refusals in order (as the service role would call them) ----
reset role;
select throws_ok($$select pg_temp.add(gen_random_uuid()::text, '11111111-0000-0000-0000-000000000001')$$, 'P0002', null, 'an unknown link is refused');
select throws_ok(format($$select pg_temp.add(%L, '11111111-0000-0000-0000-000000000001')$$, current_setting('t.tok')), 'ED001', null, 'a switched-off event refuses photos');
update public.event_contributions set enabled = true, expires_at = now() - interval '1 minute';
select throws_ok(format($$select pg_temp.add(%L, '11111111-0000-0000-0000-000000000001')$$, current_setting('t.tok')), 'ED002', null, 'an expired link refuses photos');
update public.event_contributions set expires_at = now() + interval '1 day';
update public.events set status = 'archived' where id = current_setting('t.ev')::uuid;
select throws_ok(format($$select pg_temp.add(%L, '11111111-0000-0000-0000-000000000001')$$, current_setting('t.tok')), 'ED003', null, 'an archived event refuses photos');
update public.events set status = 'active' where id = current_setting('t.ev')::uuid;

select lives_ok(format($$select pg_temp.add(%L, '11111111-0000-0000-0000-000000000001')$$, current_setting('t.tok')), 'a signed-in person can add a photo');
select is((select count(*)::int from public.gallery_creations where folder_id = current_setting('t.fo')::uuid and contributed), 1, 'the photo lands in the event gallery');
select is((select owner_id from public.gallery_creations where folder_id = current_setting('t.fo')::uuid and contributed), '11111111-0000-0000-0000-000000000001'::uuid, 'and records who added it');
select is((select workspace_id from public.gallery_creations where folder_id = current_setting('t.fo')::uuid and contributed), current_setting('t.ws')::uuid, 'it belongs to the business workspace');
select is((select review_status from public.gallery_creations where folder_id = current_setting('t.fo')::uuid and contributed), 'approved', 'it is visible straight away unless the host holds photos');
select is((select count(*)::int from public.event_participants where event_id = current_setting('t.ev')::uuid), 1, 'the contributor is recorded as a participant');

-- The cap is 2: one more fits, a third does not (V adds the second).
select lives_ok(format($$select pg_temp.add(%L, '22222222-0000-0000-0000-000000000002')$$, current_setting('t.tok')), 'a second person can add a photo');
select throws_ok(format($$select pg_temp.add(%L, '33333333-0000-0000-0000-000000000003')$$, current_setting('t.tok')), 'ED006', null, 'the event cap stops further photos');
select throws_ok(format($$select pg_temp.add(%L, '33333333-0000-0000-0000-000000000003', 10, 1)$$, current_setting('t.tok')), 'ED006', null, 'the deployment ceiling also stops photos');
update public.event_contributions set event_cap = 50;
select throws_ok(format($$select pg_temp.add(%L, '11111111-0000-0000-0000-000000000001', 1)$$, current_setting('t.tok')), 'ED005', null, 'the per-account limit stops one person');
select throws_ok(format($$select pg_temp.add(%L, '11111111-0000-0000-0000-000000000001', 10, 500, 3600)$$, current_setting('t.tok')), 'ED007', null, 'adding photos too fast from one account is refused');
select throws_ok(format($$select pg_temp.add(%L, '33333333-0000-0000-0000-000000000003', 10, 500, 0, 2)$$, current_setting('t.tok')), 'ED008', null, 'too many uploads through one link are refused');
select lives_ok(format($$select pg_temp.add(%L, '33333333-0000-0000-0000-000000000003')$$, current_setting('t.tok')), 'W can add when no limit is hit');

-- ---- Blocking ----
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select throws_ok(format($$select public.set_event_participant_blocked(%L, '11111111-0000-0000-0000-000000000001', true)$$, current_setting('t.ev')), '42501', null, 'an operator cannot block');
select throws_ok(format($$select * from public.event_participants_directory(%L)$$, current_setting('t.ev')), '42501', null, 'an operator cannot list participants');
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select lives_ok(format($$select public.set_event_participant_blocked(%L, '11111111-0000-0000-0000-000000000001', true)$$, current_setting('t.ev')), 'an owner can block a participant');
select is((select photo_count from public.event_participants_directory(current_setting('t.ev')::uuid) where email = 'u@example.test'), 1::bigint, 'the directory shows email and photo count to hosts');
select throws_ok(format($$select public.set_event_participant_blocked(%L, '44444444-0000-0000-0000-000000000004', true)$$, current_setting('t.ev')), 'P0002', null, 'blocking someone who never contributed is refused');
reset role;
select throws_ok(format($$select pg_temp.add(%L, '11111111-0000-0000-0000-000000000001')$$, current_setting('t.tok')), 'ED004', null, 'a blocked account cannot add photos');

-- ---- The contribute page's view of the event ----
select is((public.contribution_info(current_setting('t.tok')::uuid, '11111111-0000-0000-0000-000000000001')->>'state'), 'blocked', 'a blocked account is told so');
select is((public.contribution_info(current_setting('t.tok')::uuid, '22222222-0000-0000-0000-000000000002')->>'my_count')::int, 1, 'info counts a person''s own photos');
select is((public.contribution_info(current_setting('t.tok')::uuid)->>'contributed_total')::int, 3, 'info counts the photos in the event');
select is(public.contribution_info(gen_random_uuid()), null, 'an unknown link has no info');

-- ---- Approve first: held photos stay out of public view until approved ----
update public.event_contributions set approve_first = true, event_cap = 100;
select set_config('t.held', pg_temp.add(current_setting('t.tok'), '22222222-0000-0000-0000-000000000002')::text, true);
select is((select review_status from public.gallery_creations where id = current_setting('t.held')::uuid), 'pending', 'a photo is held when the host reviews first');
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select throws_ok(format($$select public.approve_event_photo(%L)$$, current_setting('t.held')), '42501', null, 'an operator cannot approve');
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok(format($$select public.approve_event_photo(%L)$$, current_setting('t.held')), 'an admin can approve');
select is((select review_status from public.gallery_creations where id = current_setting('t.held')::uuid), 'approved', 'an approved photo becomes visible');

-- ---- Deleting ----
reset role;
select throws_ok(format($$select * from public.delete_own_contribution(%L, '22222222-0000-0000-0000-000000000002', %L)$$, current_setting('t.tok'), current_setting('t.held')), 'ED010', null,
  'a participant cannot delete while the host has not allowed it');
select throws_ok(format($$select * from public.delete_own_contribution(%L, '33333333-0000-0000-0000-000000000003', %L)$$, current_setting('t.tok'), current_setting('t.held')), 'P0002', null,
  'a participant cannot delete someone else''s photo');
update public.event_contributions set participants_can_delete = true;
select is((select count(*)::int from public.delete_own_contribution(current_setting('t.tok')::uuid, '22222222-0000-0000-0000-000000000002', current_setting('t.held')::uuid)), 1,
  'a participant can delete their own photo once allowed, and gets the file paths back');
select is((select count(*)::int from public.gallery_creations where id = current_setting('t.held')::uuid), 0, 'the photo is gone');
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select is((select count(*)::int from public.gallery_creations where folder_id = current_setting('t.fo')::uuid), 3, 'the team can read contributed photos');
delete from public.gallery_creations where contributed and owner_id = '22222222-0000-0000-0000-000000000002';
select is((select count(*)::int from public.gallery_creations where contributed and owner_id = '22222222-0000-0000-0000-000000000002'), 1,
  'an operator cannot delete a participant''s photo');
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
delete from public.gallery_creations where contributed and owner_id = '22222222-0000-0000-0000-000000000002';
select is((select count(*)::int from public.gallery_creations where contributed and owner_id = '22222222-0000-0000-0000-000000000002'), 0,
  'an admin can delete a participant''s photo');

-- ---- Reports ----
reset role;
select set_config('t.photo', (select id::text from public.gallery_creations where owner_id = '33333333-0000-0000-0000-000000000003' and contributed), true);
select pg_temp.as_user('11111111-0000-0000-0000-000000000001', 'u@example.test');
select lives_ok(format($$select public.report_event_photo(%L, %L, 'Not appropriate')$$, current_setting('t.tok'), current_setting('t.photo')), 'a signed-in person can report a photo');
select lives_ok(format($$select public.report_event_photo(%L, %L, 'again')$$, current_setting('t.tok'), current_setting('t.photo')), 'reporting twice is harmless');
select is((select count(*)::int from public.creation_reports), 0, 'a reporter cannot read reports');
select throws_ok(format($$select public.report_event_photo(%L, %L, %L)$$, current_setting('t.tok'), current_setting('t.photo'), repeat('x', 301)), '22023', null, 'a long reason is rejected');
select throws_ok(format($$select public.report_event_photo(gen_random_uuid(), %L, null)$$, current_setting('t.photo')), 'P0002', null, 'a report needs a valid link');
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select is((select count(*)::int from public.creation_reports), 1, 'a host sees one report, not two');
select lives_ok(format($$select public.dismiss_photo_report(%L)$$, (select id::text from public.creation_reports limit 1)), 'a host can dismiss a report');
select is((select count(*)::int from public.gallery_creations where id = current_setting('t.photo')::uuid), 1, 'a report deletes nothing');

-- ---- Rotating the link ----
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select throws_ok(format($$select public.rotate_event_contribution_link(%L)$$, current_setting('t.ev')), '42501', null, 'an operator cannot rotate the link');
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select isnt(public.rotate_event_contribution_link(current_setting('t.ev')::uuid)::text, current_setting('t.tok'), 'rotating gives a new link');
reset role;
select is(public.contribution_info(current_setting('t.tok')::uuid), null, 'the old link stops working');

-- ---- Privileges ----
select is(has_function_privilege('anon', 'public.add_contribution(uuid, uuid, text, text, bigint, integer, integer, integer, integer)', 'execute'), false, 'anonymous callers cannot call add_contribution');
select is(has_function_privilege('authenticated', 'public.add_contribution(uuid, uuid, text, text, bigint, integer, integer, integer, integer)', 'execute'), false, 'signed-in callers cannot call it either');
select is(has_function_privilege('authenticated', 'public.contribution_info(uuid, uuid)', 'execute'), false, 'nor read another person''s info');
select is(has_function_privilege('service_role', 'public.add_contribution(uuid, uuid, text, text, bigint, integer, integer, integer, integer)', 'execute'), true, 'the service role can');

select * from finish();
rollback;
