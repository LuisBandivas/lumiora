-- Phase 4: business workspaces, roles, invitations, ownership transfer.
-- Written before the migration. Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(84);

-- Users: A creates the business; B, C, D join; E is an outsider; F tests expiry.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@example.test'),
  ('dddddddd-0000-0000-0000-000000000004', 'd@example.test'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'e@example.test'),
  ('ffffffff-0000-0000-0000-000000000006', 'f@example.test');

-- Switch the session user. Always call after `reset role`.
create function pg_temp.as_user(p_id uuid, p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;

-- ---- Fixed role-to-permission table ----
select is(public.role_permits('owner', 'workspace.delete'), true, 'owner can delete the workspace');
select is(public.role_permits('admin', 'workspace.delete'), false, 'admin cannot delete the workspace');
select is(public.role_permits('admin', 'members.manage'), true, 'admin can manage members');
select is(public.role_permits('admin', 'branding.manage'), true, 'admin can manage branding');
select is(public.role_permits('operator', 'members.manage'), false, 'operator cannot manage members');
select is(public.role_permits('operator', 'events.run'), true, 'operator can run events');
select is(public.role_permits('operator', 'branding.manage'), false, 'operator cannot manage branding');
select is(public.role_permits('viewer', 'content.read'), true, 'viewer can read content');
select is(public.role_permits('viewer', 'content.write'), false, 'viewer cannot write content');
select is(public.role_permits('owner', 'no.such.action'), false, 'an unknown action is never permitted');

-- ---- Creating a business workspace (as A) ----
-- Creating a workspace needs approval (ADR 0004). A is approved the way an administrator would do it.
insert into public.business_access (user_id) values ('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select set_config('t.ws', public.create_business_workspace('Studio')::text, true);
select isnt(current_setting('t.ws', true), null, 'create_business_workspace returns an id');
select is((select kind from public.workspaces where id = current_setting('t.ws')::uuid), 'business', 'the workspace is a business workspace');
select is(public.workspace_role(current_setting('t.ws')::uuid), 'owner', 'the creator is the owner');
select throws_ok($$select public.create_business_workspace('   ')$$, '22023', null, 'a blank name is rejected');
select is((select count(*)::int from public.workspaces), 2, 'A sees personal and business workspaces (multi-workspace)');

-- ---- Invitations (as A, the owner) ----
select throws_ok(format($$select public.invite_to_workspace(%L, 'x@example.test', 'owner')$$, current_setting('t.ws')),
  '22023', null, 'an invitation cannot grant the owner role');
select throws_ok(format($$select public.invite_to_workspace(%L, 'not-an-email', 'viewer')$$, current_setting('t.ws')),
  '22023', null, 'an invalid email is rejected');
select throws_ok($$select public.invite_to_workspace(md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid, 'x@example.test', 'viewer')$$,
  '22023', null, 'a personal workspace cannot have invitations');
select set_config('t.tok_b', public.invite_to_workspace(current_setting('t.ws')::uuid, 'B@Example.test', 'admin')::text, true);
select set_config('t.tok_c', public.invite_to_workspace(current_setting('t.ws')::uuid, 'c@example.test', 'operator')::text, true);
select set_config('t.tok_d', public.invite_to_workspace(current_setting('t.ws')::uuid, 'd@example.test', 'viewer')::text, true);
select is((select count(*)::int from public.workspace_invitations), 3, 'the owner sees three pending invitations');
select is((select email from public.workspace_invitations where role = 'admin'), 'b@example.test', 'invitation emails are normalised to lower case');
select set_config('t.tok_f', public.invite_to_workspace(current_setting('t.ws')::uuid, 'f@example.test', 'viewer')::text, true);
select set_config('t.tok_e', public.invite_to_workspace(current_setting('t.ws')::uuid, 'e@example.test', 'viewer')::text, true);
select set_config('t.inv_e', (select id::text from public.workspace_invitations where email = 'e@example.test'), true);
select public.revoke_workspace_invitation(current_setting('t.inv_e')::uuid);
select is((select count(*)::int from public.workspace_invitations where email = 'e@example.test'), 0, 'the owner can revoke an invitation');

-- ---- Outsider E: no visibility, no powers, cannot use someone else's invitation ----
reset role;
update public.workspace_invitations set expires_at = now() - interval '1 day' where email = 'f@example.test';
select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000005', 'e@example.test');
select is_empty($$select id from public.workspaces where kind = 'business'$$, 'E cannot see the business workspace');
select is_empty($$select id from public.workspace_invitations$$, 'E cannot see invitations');
select is_empty(format($$select user_id from public.workspace_members where workspace_id = %L$$, current_setting('t.ws')), 'E cannot see business memberships');
select throws_ok(format($$select public.invite_to_workspace(%L, 'x@example.test', 'viewer')$$, current_setting('t.ws')),
  '42501', null, 'E cannot invite');
select throws_ok(format($$select public.accept_workspace_invitation(%L)$$, current_setting('t.tok_b')),
  'P0002', null, 'E cannot accept an invitation addressed to B');
select throws_ok(format($$select public.accept_workspace_invitation(%L)$$, current_setting('t.inv_e')),
  'P0002', null, 'a revoked or unknown invitation cannot be accepted');
select throws_ok(format($$select public.workspace_member_directory(%L)$$, current_setting('t.ws')),
  '42501', null, 'E cannot read the member directory');
select throws_ok(format($$select public.delete_business_workspace(%L)$$, current_setting('t.ws')),
  '42501', null, 'E cannot delete the workspace');

-- ---- Expired invitation (F) ----
reset role;
select pg_temp.as_user('ffffffff-0000-0000-0000-000000000006', 'f@example.test');
select throws_ok(format($$select public.accept_workspace_invitation(%L)$$, current_setting('t.tok_f')),
  'P0002', null, 'an expired invitation cannot be accepted');

-- ---- Accepting invitations ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select is(public.accept_workspace_invitation(current_setting('t.tok_b')::uuid), current_setting('t.ws')::uuid, 'B accepts and gets the workspace id');
select is(public.workspace_role(current_setting('t.ws')::uuid), 'admin', 'B is an admin');
select throws_ok(format($$select public.accept_workspace_invitation(%L)$$, current_setting('t.tok_b')),
  'P0002', null, 'an invitation cannot be used twice');
select is((select count(*)::int from public.workspaces), 2, 'B belongs to two workspaces (personal and business)');
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select public.accept_workspace_invitation(current_setting('t.tok_c')::uuid);
select is(public.workspace_role(current_setting('t.ws')::uuid), 'operator', 'C is an operator');
reset role;
select pg_temp.as_user('dddddddd-0000-0000-0000-000000000004', 'd@example.test');
select public.accept_workspace_invitation(current_setting('t.tok_d')::uuid);
select is(public.workspace_role(current_setting('t.ws')::uuid), 'viewer', 'D is a viewer');

-- ---- Viewer D and operator C have no management powers ----
select throws_ok(format($$select public.invite_to_workspace(%L, 'x@example.test', 'viewer')$$, current_setting('t.ws')),
  '42501', null, 'a viewer cannot invite');
select is_empty($$select id from public.workspace_invitations$$, 'a viewer cannot see invitations');
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select throws_ok(format($$select public.invite_to_workspace(%L, 'x@example.test', 'viewer')$$, current_setting('t.ws')),
  '42501', null, 'an operator cannot invite');
select throws_ok(format($$select public.change_member_role(%L, 'dddddddd-0000-0000-0000-000000000004', 'operator')$$, current_setting('t.ws')),
  '42501', null, 'an operator cannot change roles');
select throws_ok(format($$select public.remove_workspace_member(%L, 'dddddddd-0000-0000-0000-000000000004')$$, current_setting('t.ws')),
  '42501', null, 'an operator cannot remove other members');
select throws_ok(format($$select public.workspace_member_directory(%L)$$, current_setting('t.ws')),
  '42501', null, 'an operator cannot read the member directory');
select throws_ok(format($$select public.rename_business_workspace(%L, 'Hijack')$$, current_setting('t.ws')),
  '42501', null, 'an operator cannot rename the workspace');
select is((select count(*)::int from public.workspace_members where workspace_id = current_setting('t.ws')::uuid), 4,
  'members can see who else is in their workspace');

-- ---- Admin B: manages operators and viewers only ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select lives_ok(format($$select public.invite_to_workspace(%L, 'g@example.test', 'operator')$$, current_setting('t.ws')), 'an admin can invite an operator');
select throws_ok(format($$select public.invite_to_workspace(%L, 'h@example.test', 'admin')$$, current_setting('t.ws')),
  '42501', null, 'an admin cannot invite another admin');
select lives_ok(format($$select public.change_member_role(%L, 'cccccccc-0000-0000-0000-000000000003', 'viewer')$$, current_setting('t.ws')), 'an admin can change an operator to viewer');
select is((select role from public.workspace_members where user_id = 'cccccccc-0000-0000-0000-000000000003' and workspace_id = current_setting('t.ws')::uuid),
  'viewer', 'the role change took effect');
select lives_ok(format($$select public.change_member_role(%L, 'cccccccc-0000-0000-0000-000000000003', 'operator')$$, current_setting('t.ws')), 'an admin can change it back');
select throws_ok(format($$select public.change_member_role(%L, 'dddddddd-0000-0000-0000-000000000004', 'admin')$$, current_setting('t.ws')),
  '42501', null, 'an admin cannot promote someone to admin');
select throws_ok(format($$select public.change_member_role(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'viewer')$$, current_setting('t.ws')),
  '42501', null, 'an admin cannot change the owner');
select throws_ok(format($$select public.change_member_role(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'viewer')$$, current_setting('t.ws')),
  '42501', null, 'nobody can change their own role');
select throws_ok(format($$select public.remove_workspace_member(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$$, current_setting('t.ws')),
  '42501', null, 'an admin cannot remove the owner');
select is((select count(*)::int from public.workspace_member_directory(current_setting('t.ws')::uuid)), 4, 'the admin sees four members in the directory');
select ok((select bool_or(email = 'a@example.test') from public.workspace_member_directory(current_setting('t.ws')::uuid)), 'the directory includes member emails');
select lives_ok(format($$select public.rename_business_workspace(%L, 'Studio North')$$, current_setting('t.ws')), 'an admin can rename the workspace');
select is((select name from public.workspaces where id = current_setting('t.ws')::uuid), 'Studio North', 'the new name is stored');
select throws_ok($$select public.rename_business_workspace(md5('workspace:personal:bbbbbbbb-0000-0000-0000-000000000002')::uuid, 'x')$$,
  '22023', null, 'a personal workspace cannot be renamed');
select throws_ok(format($$select public.delete_business_workspace(%L)$$, current_setting('t.ws')),
  '42501', null, 'an admin cannot delete the workspace');
select lives_ok(format($$select public.remove_workspace_member(%L, 'dddddddd-0000-0000-0000-000000000004')$$, current_setting('t.ws')), 'an admin can remove a viewer');
select is(public.is_workspace_member(current_setting('t.ws')::uuid), true, 'B is still a member');

-- ---- Removed member D loses access ----
reset role;
select pg_temp.as_user('dddddddd-0000-0000-0000-000000000004', 'd@example.test');
select is(public.is_workspace_member(current_setting('t.ws')::uuid), false, 'a removed member is no longer a member');
select is_empty($$select id from public.workspaces where kind = 'business'$$, 'a removed member cannot see the workspace');

-- ---- Owner A: promote, leave rules, gallery assignment ----
reset role;
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select throws_ok(format($$select public.change_member_role(%L, 'cccccccc-0000-0000-0000-000000000003', 'owner')$$, current_setting('t.ws')),
  '22023', null, 'the owner role can only move through a transfer');
select lives_ok(format($$select public.change_member_role(%L, 'cccccccc-0000-0000-0000-000000000003', 'admin')$$, current_setting('t.ws')), 'the owner can promote to admin');
select throws_ok(format($$select public.remove_workspace_member(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$$, current_setting('t.ws')),
  '42501', null, 'the owner cannot leave without transferring');
select lives_ok(format($$insert into public.gallery_folders (id, owner_id, name, workspace_id)
  values ('f0000000-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-000000000001', 'Try business', %L)$$, current_setting('t.ws')),
  'a client can try to save a folder into a business workspace');
select is((select workspace_id from public.gallery_folders where id = 'f0000000-0000-0000-0000-00000000000c'),
  md5('workspace:personal:aaaaaaaa-0000-0000-0000-000000000001')::uuid,
  'gallery rows still go to the personal workspace until Phase 5');

-- ---- Leaving ----
reset role;
select pg_temp.as_user('cccccccc-0000-0000-0000-000000000003', 'c@example.test');
select lives_ok(format($$select public.remove_workspace_member(%L, 'cccccccc-0000-0000-0000-000000000003')$$, current_setting('t.ws')), 'a member can leave');
select is(public.is_workspace_member(current_setting('t.ws')::uuid), false, 'the member who left has no access');

-- ---- Ownership transfer ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select throws_ok(format($$select public.transfer_workspace_ownership(%L, 'bbbbbbbb-0000-0000-0000-000000000002')$$, current_setting('t.ws')),
  '42501', null, 'an admin cannot transfer ownership');
reset role;
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');
select throws_ok(format($$select public.transfer_workspace_ownership(%L, 'eeeeeeee-0000-0000-0000-000000000005')$$, current_setting('t.ws')),
  '22023', null, 'ownership can only go to an existing member');
select lives_ok(format($$select public.transfer_workspace_ownership(%L, 'bbbbbbbb-0000-0000-0000-000000000002')$$, current_setting('t.ws')), 'the owner can transfer ownership');
select is(public.workspace_role(current_setting('t.ws')::uuid), 'admin', 'the former owner becomes an admin');
select is((select count(*)::int from public.workspace_members where workspace_id = current_setting('t.ws')::uuid and role = 'owner'), 1, 'there is still exactly one owner');
select throws_ok(format($$select public.delete_business_workspace(%L)$$, current_setting('t.ws')),
  '42501', null, 'the former owner cannot delete the workspace');

-- ---- Deleting ----
reset role;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');
select throws_ok($$select public.delete_business_workspace(md5('workspace:personal:bbbbbbbb-0000-0000-0000-000000000002')::uuid)$$,
  '22023', null, 'a personal workspace cannot be deleted this way');
select lives_ok(format($$select public.delete_business_workspace(%L)$$, current_setting('t.ws')), 'the new owner can delete the workspace');
select is_empty(format($$select id from public.workspaces where id = %L$$, current_setting('t.ws')), 'the workspace is gone');
reset role;
select is_empty(format($$select user_id from public.workspace_members where workspace_id = %L$$, current_setting('t.ws')), 'its memberships are gone');
select is_empty(format($$select id from public.workspace_invitations where workspace_id = %L$$, current_setting('t.ws')), 'its invitations are gone');

-- ---- Anonymous ----
set local role anon;
select throws_ok($$select public.create_business_workspace('x')$$, '42501', null, 'anon cannot create workspaces');
select throws_ok($$select public.accept_workspace_invitation(gen_random_uuid())$$, '42501', null, 'anon cannot accept invitations');
select throws_ok($$select id from public.workspace_invitations$$, '42501', null, 'anon cannot read invitations');

select * from finish();
rollback;
