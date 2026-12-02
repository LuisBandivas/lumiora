-- Per-account limits enforced in the database.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test');

-- Size checks run first, while the account is still under its count limits.
select throws_ok(
  $$insert into public.gallery_creations (owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'big', 'x', 'aaaaaaaa-0000-0000-0000-000000000001/b.png', 'aaaaaaaa-0000-0000-0000-000000000001/b-t.png', 26214401)$$,
  '23514', null, 'a creation over 25 MB is rejected');
select throws_ok(
  $$insert into public.custom_assets (owner_id, kind, name, path, mime_type, byte_size)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'sticker', 'big', 'aaaaaaaa-0000-0000-0000-000000000001/b.png', 'image/png', 5242881)$$,
  '23514', null, 'a custom asset over 5 MB is rejected');

-- Count limits: the 26th of each is rejected.
insert into public.gallery_creations (owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
select 'aaaaaaaa-0000-0000-0000-000000000001', 't' || i, 'x',
       'aaaaaaaa-0000-0000-0000-000000000001/' || i || '.png',
       'aaaaaaaa-0000-0000-0000-000000000001/' || i || '-t.png', 1
from generate_series(1, 25) as i;
select throws_ok(
  $$insert into public.gallery_creations (owner_id, title, template_id, png_path, thumbnail_path, png_bytes)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'over', 'x', 'aaaaaaaa-0000-0000-0000-000000000001/26.png', 'aaaaaaaa-0000-0000-0000-000000000001/26-t.png', 1)$$,
  'P0001', 'Gallery limit of 25 creations reached', 'the 26th creation is rejected');

insert into public.custom_assets (owner_id, kind, name, path, mime_type, byte_size)
select 'aaaaaaaa-0000-0000-0000-000000000001', 'sticker', 's' || i,
       'aaaaaaaa-0000-0000-0000-000000000001/' || i || '.png', 'image/png', 1
from generate_series(1, 25) as i;
select throws_ok(
  $$insert into public.custom_assets (owner_id, kind, name, path, mime_type, byte_size)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'sticker', 'over', 'aaaaaaaa-0000-0000-0000-000000000001/26.png', 'image/png', 1)$$,
  'P0001', 'Custom asset limit of 25 reached', 'the 26th custom asset is rejected');

select * from finish();
rollback;
