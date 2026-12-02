-- Two-user isolation tests for the private gallery, sharing and custom assets.
-- Run from core/backend with: npx supabase db reset && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- Fixtures, created as the postgres superuser.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test');

insert into public.gallery_folders (id, owner_id, name)
  values ('f0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'A folder');
insert into public.gallery_creations (id, owner_id, folder_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001',
          'f0000000-0000-0000-0000-00000000000a', 'A pic', 'x',
          'aaaaaaaa-0000-0000-0000-000000000001/one.png', 'aaaaaaaa-0000-0000-0000-000000000001/one-thumb.png', 10);
-- A second, unshared creation: lets B's share attempt reach the owner foreign key.
insert into public.gallery_creations (id, owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
  values ('c0000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001', 'A unshared', 'x',
          'aaaaaaaa-0000-0000-0000-000000000001/two.png', 'aaaaaaaa-0000-0000-0000-000000000001/two-thumb.png', 10);
insert into public.gallery_shares (token, owner_id, creation_id)
  values ('d0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000a');
insert into public.custom_assets (id, owner_id, kind, name, path, mime_type, byte_size)
  values ('e0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'sticker', 's',
          'aaaaaaaa-0000-0000-0000-000000000001/s.png', 'image/png', 10);
insert into storage.objects (bucket_id, name, owner_id)
  values ('gallery-private', 'aaaaaaaa-0000-0000-0000-000000000001/one.png', 'aaaaaaaa-0000-0000-0000-000000000001'),
         ('custom-assets', 'aaaaaaaa-0000-0000-0000-000000000001/s.png', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ---- Act as user B ----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);

select is_empty($$select id from public.gallery_creations$$, 'B sees none of A''s creations');
select is_empty($$select id from public.gallery_folders$$, 'B sees none of A''s folders');
select is_empty($$select token from public.gallery_shares$$, 'B sees none of A''s share links');
select is_empty($$select id from public.custom_assets$$, 'B sees none of A''s custom assets');
select is_empty($$select * from public.gallery_page()$$, 'B gallery_page is empty');
select is((select (public.gallery_overview()->>'total')::int), 0, 'B overview total is 0');

select is_empty($$update public.gallery_creations set title = 'pwned' returning id$$, 'B cannot update A creation');
select is_empty($$delete from public.gallery_creations returning id$$, 'B cannot delete A creation');
select is_empty($$delete from public.gallery_shares returning token$$, 'B cannot revoke A share');

select throws_ok(
  $$insert into public.gallery_creations (owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 't', 'x', 'aaaaaaaa-0000-0000-0000-000000000001/z.png', 'aaaaaaaa-0000-0000-0000-000000000001/z-t.png', 1)$$,
  '42501', null, 'B cannot insert a creation owned by A');
select throws_ok(
  $$insert into public.gallery_shares (owner_id, creation_id)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-00000000000b')$$,
  '23503', null, 'B cannot share A''s creation');
select throws_ok(
  $$insert into public.gallery_creations (owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 't', 'x', 'aaaaaaaa-0000-0000-0000-000000000001/y.png', 'bbbbbbbb-0000-0000-0000-000000000002/y-t.png', 1)$$,
  '23514', null, 'B cannot point a creation at A''s storage path');

select is_empty($$select name from storage.objects where bucket_id = 'gallery-private'$$, 'B cannot list A''s gallery objects');
select is_empty($$select name from storage.objects where bucket_id = 'custom-assets'$$, 'B cannot list A''s custom asset objects');
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('gallery-private', 'aaaaaaaa-0000-0000-0000-000000000001/evil.png', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  '42501', null, 'B cannot upload into A''s prefix');

-- ---- Act as anonymous ----
reset role;
set local role anon;
select is_empty($$select id from public.gallery_creations$$, 'anon sees no creations');
select throws_ok($$select * from public.gallery_page()$$, '42501', null, 'anon cannot call gallery_page');
select throws_ok($$select public.gallery_overview()$$, '42501', null, 'anon cannot call gallery_overview');
select is_empty($$select token from public.gallery_shares$$, 'anon sees no share links');
select is_empty($$select id from public.custom_assets$$, 'anon sees no custom assets');

-- ---- Act as user A: owner can still use their own data ----
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.gallery_page()), 2, 'A sees their own creations');

select * from finish();
rollback;
