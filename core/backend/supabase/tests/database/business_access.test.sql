-- Approval-gated business access (ADR 0004): requests, decisions, the gate on create_business_workspace, and the limits.
-- Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- A never asks; B asks, is declined, asks again and is approved; C is invited into B's workspace; X is an administrator.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@example.test'),
  ('dddddddd-0000-0000-0000-000000000004', 'x@example.test');
insert into public.platform_admins (user_id) values ('dddddddd-0000-0000-0000-000000000004');

create function pg_temp.as_user(p_id uuid, p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;

-- ---- Before approval (B) ----
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select throws_ok($$select public.create_business_workspace('Studio One')$$, '42501', 'Business access has not been approved for this account',
  'an account without approval cannot create a business workspace');
select set_config('t.req1', public.submit_business_access_request('  Golden Hour Booths ', 'b@example.test', 'Weddings and corporate events')::text, true);
select isnt(current_setting('t.req1', true), null, 'a request can be submitted');
select is((select approved from public.my_business_access()), false, 'a pending request is not approval');
select is((select request_status from public.my_business_access()), 'pending', 'the request shows as pending');
select throws_ok($$select public.submit_business_access_request('Again', 'b@example.test', 'More')$$, '23505', 'You already have a request waiting for review',
  'only one request can wait at a time');
select throws_ok($$select public.submit_business_access_request('   ', 'b@example.test', 'Weddings')$$, '22023', null, 'a blank business name is rejected');
select throws_ok($$select public.submit_business_access_request('Booths', 'x', 'Weddings')$$, '22023', null, 'a contact that is too short is rejected');
select throws_ok($$select public.submit_business_access_request('Booths', 'b@example.test', '  ')$$, '22023', null, 'a blank description is rejected');
select throws_ok($$select * from public.business_access_requests$$, '42501', null, 'clients cannot read the requests table directly');
select throws_ok($$insert into public.business_access (user_id) values ('bbbbbbbb-0000-0000-0000-000000000002')$$, '42501', null,
  'a client cannot approve themselves');
select throws_ok($$update public.business_access_requests set status = 'approved'$$, '42501', null, 'a client cannot decide a request');
select throws_ok($$insert into public.platform_admins (user_id) values ('bbbbbbbb-0000-0000-0000-000000000002')$$, '42501', null,
  'a client cannot make themselves an administrator');
select throws_ok($$select public.create_business_workspace('Studio One')$$, '42501', null, 'a pending request still cannot create a workspace');

-- ---- Declined, then asks again ----
reset role;
select throws_ok(format($$update public.business_access_requests set status = 'declined' where id = %L$$, current_setting('t.req1')),
  '23514', null, 'a declined request must carry a reason');
select lives_ok(format($$update public.business_access_requests set status = 'declined', decision_reason = 'Not enough detail', decided_by = 'dddddddd-0000-0000-0000-000000000004' where id = %L$$, current_setting('t.req1')),
  'an administrator can decline with a reason');
select is((select decided_at is not null from public.business_access_requests where id = current_setting('t.req1')::uuid), true, 'the decision time is stamped');
select is((select count(*)::int from public.business_access where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'declining does not approve');
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select is((select request_status from public.my_business_access()), 'declined', 'the person sees the request was declined');
select is((select decision_reason from public.my_business_access()), 'Not enough detail', 'and the reason');
select set_config('t.req2', public.submit_business_access_request('Golden Hour Booths', 'b@example.test', 'Weddings, with more detail this time')::text, true);
select is((select request_status from public.my_business_access()), 'pending', 'a declined person can reapply');

-- ---- Approved ----
reset role;
select throws_ok(format($$update public.business_access_requests set status = 'approved' where id = %L$$, current_setting('t.req1')),
  '22023', null, 'a decided request cannot be changed');
select lives_ok(format($$update public.business_access_requests set status = 'approved', decided_by = 'dddddddd-0000-0000-0000-000000000004' where id = %L$$, current_setting('t.req2')),
  'an administrator can approve a request');
select is((select count(*)::int from public.business_access where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 1, 'approving creates the approval');
select is((select approved_by from public.business_access where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 'dddddddd-0000-0000-0000-000000000004'::uuid,
  'the approval records who approved');
select is((select request_id from public.business_access where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), current_setting('t.req2')::uuid,
  'and which request');
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select is((select approved from public.my_business_access()), true, 'the person sees they are approved');
select is((select request_status from public.my_business_access()), 'approved', 'and that the latest request was approved');
select set_config('t.ws1', public.create_business_workspace('Studio One')::text, true);
select is(public.workspace_role(current_setting('t.ws1')::uuid), 'owner', 'an approved account can create a workspace and owns it');
select throws_ok($$select public.submit_business_access_request('Again', 'b@example.test', 'More')$$, '22023', null,
  'an approved account cannot submit another request');

-- ---- The per-account limit is a platform setting ----
reset role;
update public.platform_settings set value = 2 where key = 'max_business_workspaces';
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok($$select public.create_business_workspace('Studio Two')$$, 'a second workspace is allowed under a limit of 2');
select throws_ok($$select public.create_business_workspace('Studio Three')$$, '53400', 'You have reached the limit of 2 business workspaces',
  'a third workspace is refused at the configured limit');

-- ---- Removing approval ----
reset role;
delete from public.business_access where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select throws_ok($$select public.create_business_workspace('Studio Four')$$, '42501', null, 'without approval no new workspace can be created');
select is((select count(*)::int from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
           where m.user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and m.role = 'owner' and w.kind = 'business'), 2,
  'existing workspaces keep working');

-- ---- A member who was invited needs no approval of their own ----
reset role;
insert into public.workspace_members (workspace_id, user_id, role)
  values (current_setting('t.ws1')::uuid, 'cccccccc-0000-0000-0000-000000000003', 'operator');
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select is(public.workspace_role(current_setting('t.ws1')::uuid), 'operator', 'an invited member works in the workspace');
select is((select approved from public.my_business_access()), false, 'but is not approved to create their own');
select throws_ok($$select public.create_business_workspace('C Booths')$$, '42501', null, 'and cannot create one');

-- ---- Someone who never asked ----
reset role;
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select is((select approved from public.my_business_access()), false, 'a person who never asked is not approved');
select is((select request_status from public.my_business_access()), null, 'and has no request');

-- ---- What clients can reach ----
reset role;
select is(has_function_privilege('anon', 'public.submit_business_access_request(text, text, text)', 'execute')
       or has_function_privilege('anon', 'public.my_business_access()', 'execute'), false, 'signed-out visitors cannot call either function');
select is(has_function_privilege('authenticated', 'public.business_access_request_decide()', 'execute'), false, 'the decision trigger is internal');
select is((select count(*)::int from pg_class where oid in ('public.platform_admins'::regclass, 'public.business_access_requests'::regclass,
           'public.business_access'::regclass) and relrowsecurity), 3, 'row level security is on for all three tables');
select is(has_table_privilege('anon', 'public.business_access', 'select') or has_table_privilege('authenticated', 'public.business_access', 'select')
       or has_table_privilege('authenticated', 'public.platform_admins', 'select'), false, 'clients have no table privileges');
select is(has_table_privilege('service_role', 'public.platform_admins', 'select') and has_table_privilege('service_role', 'public.business_access_requests', 'select')
      and has_table_privilege('service_role', 'public.business_access', 'select'), true, 'Edge Functions can read all three');

select * from finish();
rollback;
