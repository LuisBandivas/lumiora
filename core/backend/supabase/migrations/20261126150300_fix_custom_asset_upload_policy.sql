-- In the original policy, bare `name` inside the subquery resolved to
-- custom_assets.name (the display filename), not storage.objects.name.
alter policy "owners upload custom assets" on storage.objects
  with check (
    bucket_id = 'custom-assets'
    and (storage.foldername(storage.objects.name))[1] = (select auth.uid()::text)
    and exists (
      select 1 from public.custom_assets a
      where a.owner_id = (select auth.uid())
        and a.path = storage.objects.name
    )
  );
