# 0001 — Workspace-based tenancy for consumers and photobooth businesses

**Status:** Accepted direction (2026-12-02). Nothing below is built yet. Items marked **Open** are unresolved.

## Context

Ephemora is consumer-only today. Every saved record is owned by one user through `owner_id`, and Storage paths start with the user id. Photobooth businesses also need to run events, share operators, deliver client galleries and brand them. Both segments should share one platform and one gallery engine, and creation must stay local-first.

## Decision

1. **Workspace is the ownership boundary.** Every account gets a personal workspace. A user can create business workspaces (self-serve) and belong to several workspaces. `created_by` records who acted; it does not determine ownership.
2. **Fixed roles:** Owner (one per workspace), Admin, Operator, Viewer. Permissions come from one fixed role-to-permission table exposed through a Postgres helper used by RLS and trusted Edge Functions. No custom roles and no per-event assignment in v1.
3. **Members only.** Operators must be authenticated, invited members. Event guests and clients never sign in; they reach a gallery only through a scoped link.
4. **No transfer between workspaces.** A personal creation is never moved into a business workspace. A user saves a new copy to an explicit destination.
5. **One gallery engine.** Evolve `gallery_folders` into galleries additively. A business event owns exactly one gallery. `events` holds event metadata only. Keep `gallery_shares` as is unless a later phase needs the rename to `share_links`.
6. **Share links stay narrow.** A link targets one gallery or one creation, never a workspace, and the Edge Function validates the token on every request. Custom domains change only the host and branding, not authorization.
7. **Layered branding.** Gallery overrides, then workspace defaults, then Ephemora defaults. Rules for removing the "Powered by Ephemora" badge wait for entitlements.
8. **Storage.** New uploads use workspace-based paths with policies that check membership. Existing objects and owner-based policies stay untouched until the replacement is deployed and verified.
9. **Limits stay as they are** (25 creations, 25 MB) until `workspace_entitlements` exists.
10. **Technology is unchanged:** React, Vite, TypeScript, Tailwind, Supabase (Auth, Postgres, Storage, RLS, RPCs, Edge Functions) and browser Canvas rendering. No separate backend.

## Local-first constraint

Camera, editor and export must not depend on a workspace or on Supabase. Workspaces are save destinations only. A network failure must never break local capture, editing or export.

## Migration rules

Additive migrations and deterministic backfills only. Do not drop or repurpose `owner_id` or owner-based Storage paths until the replacement is verified. No real data exists yet, but migrations are written as if it did.

## Open

- Kiosk or PIN mode for shared booth tablets.
- Guest accounts, passwords and PIN-protected galleries.
- Plans, pricing, billing and the badge-removal rule.
- Verified custom domains (mechanism and phase 8 design).
- Per-account limits for custom assets and business media.

## Phase 3 status (2026-12-02)

Implemented and verified locally in `20261202140000_personal_workspaces.sql`; **not yet applied to the hosted project**.

- `workspaces` (kind `personal` or `business`) and `workspace_members` (roles owner, admin, operator, viewer), read-only for clients. One personal workspace per user and one owner per workspace are enforced by unique indexes.
- A trigger on `auth.users` creates each new user's personal workspace. `backfill_personal_workspaces()` is idempotent and covers existing users. Workspace ids are derived from the user id (`md5('workspace:personal:' || user_id)::uuid`), so every environment matches.
- `workspace_id` (nullable) was added to `gallery_folders`, `gallery_creations`, `gallery_shares` and `custom_assets`, backfilled, and is set by a database trigger so a client cannot choose it. Nothing reads it yet.
- `is_workspace_member()` and `workspace_role()` exist for the policies that arrive in Phase 4.
- Unchanged on purpose: `owner_id`, every owner-based RLS and Storage policy, Storage paths, and the frontend.
- Still to do before `workspace_id` can become `NOT NULL` or drive policies: apply to hosted, verify the backfill there, and decide how a row is assigned to a business workspace (Phase 4).
- Tests: `supabase/tests/database/workspaces.test.sql` (36 assertions). The upgrade path was also checked by seeding a database at the previous schema version and applying only this migration.

## Phases

1. Audit. 2. Stabilize and verify. 3. Personal workspaces and backfill. 4. Business workspaces, membership and roles. 5. Events and event galleries. 6. Unify gallery ownership and sharing. 7. Branding and white-label. 8. Custom domains. 9. Entitlements and billing.
