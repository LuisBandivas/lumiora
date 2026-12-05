# Ephemora — Phase 1 audit

_Snapshot: 2026-12-02, branch `dev`. Working draft. Scope: Phase 1 (audit) and Phase 2 (stabilize and verify) of the workspace and gallery evolution. No workspace schema is built in this pass._

## How this was verified

| Method | Detail |
| --- | --- |
| Static read | Five migrations, both Edge Functions, `galleryApi.ts`, `customAssets.ts`, `App.tsx`, `ExportPage.tsx`, project docs. |
| Frontend checks | `npm run lint` clean; `npm run test` 6 files / 34 tests pass; `npm run build` passes with a chunk-size warning. |
| Local Supabase | `supabase db reset` applied all 5 migrations from scratch on a local Docker stack. Hosted project not touched. |
| Two-user probe | Throwaway script against the local stack: 29 of 30 checks pass (see S1). It is not yet a committed test. |
| UI review | Chrome automation at desktop width, using upload instead of a camera. Landing, Choose look, Capture/upload, Customize, Review, Export and signed-out Gallery were viewed. |

### Not verified (gaps)

- **Mobile and tablet layout.** Resizing the browser window did not change the page viewport, so mobile widths were not reviewed. Needs a manual pass or a different harness.
- **Camera capture, capture clips, composition video** need a real camera and device testing.
- **Signed-in gallery screens** (folders, viewer, share panel, dialogs, settings) were not driven in the browser.
- **Contrast ratios and keyboard-only flows** were not measured; only visual impressions and the accessibility tree were checked.
- **Hosted project.** Migrations, Edge Functions, auth providers and URL configuration are unverified there.

## Current structure (summary)

Feature-first React 19 + Vite + Tailwind 4 app in `core/frontend`; Supabase migrations and Edge Functions in `core/backend/supabase`. Local-first creation is intact: nothing is uploaded unless the user chooses Save to gallery. Ownership is a flat `owner_id → auth.users` on `gallery_folders`, `gallery_creations`, `gallery_shares` and `custom_assets`; Storage paths are `<user_id>/…`. There are no workspaces, events, roles or entitlements. A folder is the only grouping, and a share can target one creation or one folder.

## Findings

Severity: **High** = security or data loss, **Medium** = weakens a stated requirement, **Low** = polish or tooling.

### Security and data

| ID | Sev | Finding | Evidence | Proposed smallest fix |
| --- | --- | --- | --- | --- |
| S1 | Medium | Shared image bytes are cacheable for 5 minutes, contradicting the no-store requirement. After revocation a browser that already loaded an image can keep showing it. | `shared-gallery/index.ts` sets `Cache-Control: private, max-age=300` on image responses. Probe: metadata is `no-store`, image is not. | Use `no-store` for images. Costs repeat-view speed. **Needs sign-off.** |
| S2 | Medium | `custom_assets` has no per-account count limit. Each file can be 5 MB. | Probe inserted 40 rows without error. No trigger exists, unlike `gallery_creations`. | Add a limit trigger. **The number is a product decision.** |
| S3 | Low | Ownership is `owner_id` only. Workspaces will require additive columns, new policies and a Storage path change. | All policies use `owner_id = auth.uid()`; Storage policies key on `foldername(name)[1]`. | Phase 3, per the ADR. Not changed now. |
| S4 | Low | Limits (25 creations, 25 MB) are duplicated in SQL and frontend constants. | `check_gallery_creation_limit`, `MAX_SAVED_CREATIONS`. | Leave; move to entitlements in Phase 9. |
| S5 | Info | Isolation held in every probed case: cross-user read, update, delete, spoofed insert, share of another user's creation, Storage download, signed URL, upload into another prefix, remove; anonymous access to tables and RPCs; revoked, unknown and malformed tokens; account deletion removed rows and Storage objects. | `probe.mjs` run, 29 of 30 passed. | Turn the probe into committed pgTAP and Deno tests. |

### Tooling and process

| ID | Sev | Finding | Evidence | Proposed smallest fix |
| --- | --- | --- | --- | --- |
| T1 | Medium | A stale local Supabase volume can hide unapplied migrations. `supabase start` restored a database with 3 of 5 migrations; RPC-based checks then gave false results. | "Starting database from backup" in the start output; `gallery_page` was missing. | Document `supabase db reset` before verification in `core/backend/README.md`. |
| T2 | Low | CLI artifacts are untracked. | `git status` shows `core/backend/supabase/.branches/` and `.temp/`. | Add both to `.gitignore`. |
| T3 | Low | No automated tests for RLS, Storage policies or Edge Functions. | Only 6 frontend unit-test files exist. | pgTAP and Deno tests (next step). |
| T4 | Low | The backend README says no local stack is needed, which conflicts with using one for verification. | `core/backend/README.md` hosted-deployment section. | Add a local verification section. |
| T5 | Low | Single JS chunk of 727 kB. | `vite build` warning. | Lazy-load Gallery and SharedGallery routes. Defer unless it affects measured load. |

### UI and UX (desktop only)

| ID | Sev | Finding | Evidence | Proposed smallest fix |
| --- | --- | --- | --- | --- |
| U1 | Medium | The programmatic heading focus shows a heavy rectangular outline on every step change. | Choose look screenshot: boxed `h1`. `App.tsx` `focusStep` focuses `h1` with `tabIndex=-1`. | Keep the focus move; suppress the visible ring only for programmatic heading focus, leaving all keyboard focus rings untouched. |
| U2 | Medium | "Start over (clears photos)" destroys the session with no confirmation. | `ExportPage.tsx` calls `onStartOver` directly; Review's "Edit" link is also low-prominence. | Add a confirmation dialog using the existing dialog pattern. |
| U3 | Medium | The signed-out Gallery is a very large dashed empty frame with a small message and button. | `/gallery` screenshot. | Compact empty state with the next action (create something, sign in) and what saving does. |
| U4 | Low | The camera countdown control shows on the Upload tab where it has no effect. | Capture screenshot with Upload selected. | Show it only on the camera tab. |
| U5 | Low | Direct `/create` opens "Create Your Own / Blank 1 photo", while the landing "Choose a template" opens Photostrips. | Screenshots; `selectCategory` calls in `App.tsx`. | Make the default category consistent. **Product decision.** |
| U6 | Low | Helper copy on Capture, Customize and Review is very small and low-contrast. Customize shows every control at once on desktop. | Customize screenshot. | Raise size and contrast of helper text; consider progressive disclosure later. |
| U7 | Low | Review subtitle says "image and motion clip" even when photos were uploaded and no clip exists. | Review screenshot (upload-only session). | Show the clip wording only when `photos.hasMotion`. |
| U8 | Info | Local-only versus online is explained well: footer, Capture note, and the Export "Optional online save · private by default" panel. | Screenshots. | Keep. Once business workspaces exist, Export needs an explicit save destination. |

### Added during fixes

| ID | Sev | Finding | Evidence | Status |
| --- | --- | --- | --- | --- |
| U9 | Low | Subtitles repeat the photo count for blank templates: "Blank · 1 photo · 1 photo." | Review page text. Template names such as "Blank · 1 photo" already include the count, and `photoCountLabel` adds it again on Capture, Customize and Review. | Open |
| U6a | Info | Muted text (#776957 on #f8f2e8) computes to about 4.8:1, which passes WCAG AA for normal text. The real problem is 12 px helper copy, not contrast. | Computed from the CSS tokens; not measured in a browser. | Helper copy raised to 14 px |

### Found while building the Business area

| ID | Sev | Finding | Evidence | Status |
| --- | --- | --- | --- | --- |
| U10 | Medium | The address bar was rewritten to `/create?…` on every page except `/`. `/gallery` and `/share/<token>` were affected: the first render worked, but a refresh or a later re-render read the wrong path, so a share link could show "unavailable". | `writeUrl` in `useTemplateSelection.ts` only skipped `/`. Found when `/invite/<token>` reported an invalid link. | **Fixed.** The journey address is written only on `/create`; covered by a unit test. Not separately re-tested on hosted. |

### Hardening pass (2026-12-02)

| Area | Result |
| --- | --- |
| U9 duplicated photo count | **Fixed.** One helper (`templateSummary`) is used on Choose look, Capture and Review; a test checks every template shows the count exactly once. |
| Component tests | **Added.** jsdom and Testing Library (`src/test/setup.ts`); 45 new tests cover the Team panel, Events (list, create, event page, photo permissions, client link), the Business page (states, onboarding, tabs, workspace switcher) and the Export "Save to" panel. Deliberately breaking three safety rules (operators deleting any photo, admins inviting admins, everyone seeing "New event") each failed the right tests. |
| Mobile (390 px frame) | Reviewed the sign-in dialog, Business onboarding, Events list, an event page and its photo viewer, Team, Settings, the mobile menu and the invite page. Layouts held with no clipping or horizontal scrolling. |
| Touch targets | **Fixed.** Small buttons, icon buttons and the Business tabs are now 44 px tall on phones and touch screens; desktop keeps the compact sizes. |
| Small text | **Fixed.** The 12 px helper lines in the invite form, owner note, link-copy status and event form are now 14 px. Pill labels stay at 12 px. |
| Keyboard | Opening an event moves focus to its heading and going back returns focus to its row (previously it was lost). Tabs respond to Arrow, Home and End with one tab stop; Escape closes dialogs and the photo viewer. Covered by component tests. |

Not covered by this pass: the Export "Save to" panel at phone width, signed-in My gallery at phone width, camera capture and real-device touch behaviour, screen readers, and Safari and Firefox.

**Dependency note.** `npm audit` reports a critical advisory for `cross-spawn` 7.0.6 (command injection when spawning batch files on Windows). It arrives through `eslint`, a development tool, and was already in the lockfile before the hardening pass. Production dependencies have no advisories. Updating the lint toolchain is a separate, low-urgency task.

## Status after this pass

| ID | Status |
| --- | --- |
| S1 | **Fixed.** Image responses are `no-store`; covered by `tests/edge-functions.test.mjs`. |
| S2 | **Fixed.** Migration `20261202130000` caps custom assets at 25 per account; covered by `limits.test.sql`. |
| S5 / T3 | **Done.** 25 pgTAP assertions and 10 Node integration tests, run against the local stack. |
| T1, T2, T4 | **Fixed.** README local-verification section; CLI folders ignored. |
| U1 | **Fixed.** No ring on programmatic heading focus; keyboard focus rings are unchanged. |
| U2 | **Fixed.** Start over asks for confirmation; Cancel is focused by default. |
| U3 | **Fixed.** Compact signed-out gallery that says what saving means and offers "Make something first". |
| U4 | **Fixed.** Countdown shows only on the camera tab. |
| U5 | **Fixed.** `/create` and unknown categories default to Photostrips; the landing page's blank-page link is unchanged. |
| U6 | **Partly fixed.** Helper copy on Capture and Export is 14 px. Customize still shows every control at once on desktop; progressive disclosure is deferred. |
| U7 | **Fixed.** Review says "motion clip" only when a clip exists. |
| U9 | **Fixed** in the hardening pass. |
| T5, S3, S4 | Deferred to later phases. |

### Deviations from the agreed plan

- Edge Function tests use Node's built-in test runner (`npm test` in `core/backend`) instead of Deno, because Deno is not installed here and tests that cannot be run were not committed.
- No new component tests: the repo has no component-test setup (jsdom), and adding one was out of scope. UI fixes were verified in the browser instead.
- The anon role holds Supabase's default table grants; RLS returns no rows rather than raising an error. This is safe, and the tests assert on visible rows.

## Prioritized plan for this pass

1. **Verification tests (security first).** Commit pgTAP tests for RLS and Storage, and Deno tests for `shared-gallery` and `delete-account`, derived from the probe. Fix T1, T2, T4.
2. **Decisions needed before any change** (stop triggers): S1 (cache behavior), S2 (asset limit value), U5 (default category).
3. **Targeted UI fixes:** U1, U2, U3, U4, U7, then U6.
4. **Messaging:** keep U8; add the destination placeholder only when workspaces ship.
5. **Hand over** with updated docs and issue drafts.

## Deferred to later phases (not in this pass)

Workspaces and backfill (Phase 3), business roles (4), events (5), gallery and share unification (6), branding (7), custom domains (8), entitlements (9). See [ADR 0001](adr/0001-workspace-tenancy.md).

## Hosted rollout of event contributions (2026-12-05)

Run from the repository against the linked production project `ephemora-backend`, with the project owner's approval. Read-only checks first, then each change, then a check of the result.

**Found before changing anything**
- The migration history on the hosted project was behind what had been applied by hand: three migrations (`20261202190000`, `20261205100000`, `20261205110000`) were present in the schema but not recorded. Each was confirmed present (tables and functions) before it was recorded.
- **The service role had no `SELECT` on any public table.** `20261202200000_service_role_grants.sql` had never been applied, so `shared-gallery` and `delete-account` were at risk of "permission denied" on the hosted project (the failure the README warns about). This is the same class of problem as the earlier share-link outage.
- Platform settings were right: photo limit 2,000, event cap 200, expiry 7 days, three business workspaces, and three approved accounts from the backfill.

**Done**
1. Recorded the three migrations as applied (history only, no schema change).
2. Previewed, then applied `20261202200000` (service-role grants) and `20261205120000` (event contributions), with `--include-all` because the first is older than the latest recorded migration.
3. Deployed `event-contribution` (new, JWT check off because it checks the session itself) and `shared-gallery` (now lists approved photos only), both active.

**Checked afterwards (read-only)**
- The three new tables exist with row level security on; the two new photo columns exist.
- `anon` and signed-in browsers cannot run the five service-only functions; the service role can. Signed-in browsers can run the host and report functions; `anon` cannot.
- The service role can read the tables the functions need; `anon` can read none of the new or existing ones checked.
- Smoke tests with the publishable key and no session: a random link on `shared-gallery` returns 404 (not 500, so the grants work); on `event-contribution`, a random link returns 404, a malformed one 400, an upload with no session 401, an own-photo request with no session 401, and a wrong method 405.

**Not done**
- The Authentication dashboard settings for emailed codes (both email templates, 6-digit codes valid 10 minutes, a custom sender). These cannot be made from the repository.
- The two-account rehearsal on real devices (see the Phase G steps in the plan), and the frontend deployment of the guest page.
- A check that account deletion, share revocation and the other two-account checks below pass on the hosted project (still the project owner's checklist).

## Hosted-project checklist (for the project owner)

1. Link the project and confirm the ref matches `core/frontend/.env.local`.
2. `supabase db push --dry-run`, then apply migrations; for the custom-asset fix, apply only `20261126150300` if earlier ones were run in the SQL editor.
3. Deploy `shared-gallery` and `delete-account`.
4. Allow the `/login` callback URLs; confirm Google provider if used.
5. Run the two-account checks from `core/backend/README.md`, including revocation and account deletion.
6. Device-test capture, clips and video export on Chrome, Edge, Firefox, Android Chrome and iPhone Safari; record minimum versions.
