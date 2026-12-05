-- Platform settings: administrator-editable numbers that clients can never read or change.
-- Run: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

select has_table('public', 'platform_settings', 'the settings table exists');
select is((select relrowsecurity from pg_class where oid = 'public.platform_settings'::regclass), true,
  'row level security is on');

-- Defaults agreed in ADR 0003 and ADR 0004.
select is(public.platform_setting_int('workspace_photo_limit', -1), 2000, 'a business workspace holds 2,000 photos');
select is(public.platform_setting_int('default_event_cap', -1), 200, 'default event cap is 200');
select is(public.platform_setting_int('default_expiry_days', -1), 7, 'default expiry is 7 days after the event');
select is(public.platform_setting_int('max_business_workspaces', -1), 3, 'an approved account may create 3 business workspaces');
select is(public.platform_setting_int('no_such_setting', 42), 42, 'a missing setting returns the fallback');

-- The browser roles get nothing.
select is(has_table_privilege('anon', 'public.platform_settings', 'select'), false, 'anonymous clients cannot read settings');
select is(has_table_privilege('authenticated', 'public.platform_settings', 'select'), false, 'signed-in clients cannot read settings');
select is(has_table_privilege('authenticated', 'public.platform_settings', 'update')
       or has_table_privilege('authenticated', 'public.platform_settings', 'insert')
       or has_table_privilege('authenticated', 'public.platform_settings', 'delete'), false, 'signed-in clients cannot change settings');
select is(has_function_privilege('authenticated', 'public.platform_setting_int(text, integer)', 'execute'), false,
  'signed-in clients cannot call the settings reader');
select is(has_table_privilege('service_role', 'public.platform_settings', 'select'), true, 'Edge Functions can read settings');

-- Bad values are refused at the table.
select throws_ok($$update public.platform_settings set value = -1 where key = 'workspace_photo_limit'$$, '23514', null,
  'a negative limit is rejected');
select throws_ok($$insert into public.platform_settings (key, value) values ('Bad Key', 1)$$, '23514', null,
  'a key must be lower-case words with underscores');

-- A change takes effect without a deployment.
update public.platform_settings set value = 7 where key = 'default_event_cap';
select is(public.platform_setting_int('default_event_cap', -1), 7, 'an edited setting is read back');

select * from finish();
rollback;
