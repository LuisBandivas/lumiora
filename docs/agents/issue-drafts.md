# Issue drafts (not yet created on GitHub)

Drafts for LuisBandivas/lumiora, ordered by priority. Review, edit and create them yourself; nothing here has been filed. Source: [AUDIT.md](../AUDIT.md), [ADR 0001](../adr/0001-workspace-tenancy.md).

## 1. Deploy and verify the hosted Supabase project

Apply migrations through `20261202130000`, deploy `shared-gallery` and `delete-account`, allow `/login` callback URLs, then run the local test suites against a throwaway project or follow the two-account manual checklist in `core/backend/README.md`. Acceptance: two accounts are isolated, revocation returns 404, account deletion removes files.

## 2. Device and browser verification

Verify capture, capture clips, composition video and custom-image export on Chrome, Edge, Firefox, Android Chrome and iPhone Safari. Record minimum versions in `docs/FEATURES.md`. Also review mobile and tablet layouts, which the audit could not check.

## 3. Fix duplicated photo count in subtitles (U9)

Blank templates show "Blank · 1 photo · 1 photo." on Capture, Customize and Review. Show the count once. Acceptance: no duplicated count for any template.

## 4. Progressive disclosure on Customize (U6)

Desktop shows every control at once. Group advanced controls (custom assets, stickers and text) so the next action is obvious. Needs a design decision before implementation.

## 5. Add component-test setup

The repo has no component or end-to-end tests, so UI behavior such as the Start-over confirmation is verified manually. Decide on a test setup (for example jsdom with Testing Library) before more UI work.

## 6. Code-split gallery routes (T5)

The single JS chunk is about 727 kB. Lazy-load Gallery and SharedGallery. Do this only if measured load time justifies it.

## 7. Phase 3: personal workspaces and backfill

Add `workspaces` and `workspace_members` additively, create one personal workspace per user, add nullable `workspace_id` to the gallery tables and backfill deterministically. Keep `owner_id` and owner-based Storage policies until verified. Add pgTAP tests first. Depends on ADR 0001.

## 8. Phase 4 follow-ups

Decide how invitations are delivered (an Edge Function that emails the link versus the current copied link); decide a limit on business workspaces per account; add a component-test setup so the Business screens are covered beyond the browser check; review the Business area on mobile widths and with a keyboard only. Apply the Phase 3 and 4 migrations to hosted and verify.

## 9. Phases 5 to 9 (one issue each, later)

Events and event galleries with workspace-based Storage paths (including Storage cleanup when a workspace is deleted); unify gallery ownership and sharing; branding and white-label; custom domains; entitlements and billing. Each needs its own design pass. Open questions are listed in ADR 0001.

## 10. Product decisions still open

Kiosk or PIN mode; guest accounts and PIN-protected galleries; plans and pricing; badge-removal rule; edit persistence across refresh. (Settled 2026-12-03 and 2026-12-04: template catalog sign-off, PNG format and dimensions, template change after capture, the "Surprise me" scope; see FEATURES.md.)
