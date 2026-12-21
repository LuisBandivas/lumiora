-- Duet frames in both galleries: when a frame is completed, the `duet-frame` Edge Function copies the finished frame
-- into the personal gallery of each of its two people. Each column points at that person's copy, so the app knows
-- whether it is in their gallery. The copy is the person's own: deleting it from the gallery clears the column (and the
-- app offers to save it again), and removing the duet frame leaves both copies in place.
-- Additive: two nullable columns and service-role grants; nothing existing changes.

alter table public.duet_frames
  add column owner_creation_id uuid references public.gallery_creations(id) on delete set null,
  add column partner_creation_id uuid references public.gallery_creations(id) on delete set null;

-- The function writes the copies with the service role (and takes one back if its files cannot be stored). Granted
-- explicitly, as in 20261202200000_service_role_grants.sql; the browser roles gain nothing.
grant insert, delete on public.gallery_creations to service_role;
