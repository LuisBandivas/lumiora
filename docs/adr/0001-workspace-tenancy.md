# 0001 — Workspace-based tenancy for consumers and photobooth businesses

**Status:** Accepted direction (2026-12-02). Nothing below is built yet. Items marked **Open** are unresolved.

## Context

Ephemora is consumer-only today. Every saved record is owned by one user through `owner_id`, and Storage paths start with the user id. Photobooth businesses also need to run events, share operators, deliver client galleries and brand them. Both segments should share one platform and one gallery engine, and creation must stay local-first.

## Decision

1. **Workspace is the ownership boundary.** Every account gets a personal workspace. A user can create business workspaces (self-serve) and belong to several workspaces. *(Proposed amendment: creating a business workspace requires administrator approval until billing exists; see [ADR 0004](0004-approval-gated-business-access.md).)* `created_by` records who acted; it does not determine ownership.
2. **Fixed roles:** Owner (one per workspace), Admin, Operator, Viewer. Permissions come from one fixed role-to-permission table exposed through a Postgres helper used by RLS and trusted Edge Functions. No custom roles and no per-event assignment in v1.
3. **Members only.** Operators must be authenticated, invited members. Event guests and clients never sign in; they reach a gallery only through a scoped link. *(Proposed amendment: people who contribute photos to an event sign in as non-member participants; viewers still do not. See [ADR 0003](0003-event-guest-contributions.md).)*
4. **No transfer between workspaces.** A personal creation is never moved into a business workspace. A user saves a new copy to an explicit destination.
5. **One gallery engine.** Evolve `gallery_folders` into galleries additively. A business event owns exactly one gallery. `events` holds event metadata only. Keep `gallery_shares` as is unless a later phase needs the rename to `share_links`.
6. **Share links stay narrow.** A link targets one gallery or one creation, never a workspace, and the Edge Function validates the token on every request. Custom domains change only the host and branding, not authorization. *(Proposed amendment: an event-gallery link may also carry a `contribute` capability; see [ADR 0003](0003-event-guest-contributions.md).)*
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

Implemented and verified locally in `20261202140000_personal_workspaces.sql`. **Applied to the hosted project on 2026-12-02 and verified there:** the backfill covered all 6 existing users with no gallery rows left without a `workspace_id`, and a new sign-up received its personal workspace through the trigger (7 users, 7 personal workspaces). Phase 4's `20261202150000_business_workspaces.sql` was applied the same way and all 13 functions exist. Both were run through the SQL editor, so the CLI migration history still needs `supabase migration repair`.

- `workspaces` (kind `personal` or `business`) and `workspace_members` (roles owner, admin, operator, viewer), read-only for clients. One personal workspace per user and one owner per workspace are enforced by unique indexes.
- A trigger on `auth.users` creates each new user's personal workspace. `backfill_personal_workspaces()` is idempotent and covers existing users. Workspace ids are derived from the user id (`md5('workspace:personal:' || user_id)::uuid`), so every environment matches.
- `workspace_id` (nullable) was added to `gallery_folders`, `gallery_creations`, `gallery_shares` and `custom_assets`, backfilled, and is set by a database trigger so a client cannot choose it. Nothing reads it yet.
- `is_workspace_member()` and `workspace_role()` exist for the policies that arrive in Phase 4.
- Unchanged on purpose: `owner_id`, every owner-based RLS and Storage policy, Storage paths, and the frontend.
- Still to do before `workspace_id` can become `NOT NULL` or drive policies: apply to hosted, verify the backfill there, and decide how a row is assigned to a business workspace (Phase 4).
- Tests: `supabase/tests/database/workspaces.test.sql` (36 assertions). The upgrade path was also checked by seeding a database at the previous schema version and applying only this migration.

## Phase 4 status (2026-12-02)

Database layer implemented and verified locally in `20261202150000_business_workspaces.sql`; **not applied to hosted, and no frontend yet**.

- **Fixed permission table:** `role_permits(role, action)`. Owner: everything. Admin: everything except `workspace.delete` and `workspace.transfer`. Operator: `events.run`, `content.write`, `content.read`. Viewer: `content.read`. `workspace_can(workspace, action)` exposes it to future RLS.
- **All changes go through functions** (clients still cannot write workspace tables): `create_business_workspace`, `rename_business_workspace`, `invite_to_workspace`, `revoke_workspace_invitation`, `accept_workspace_invitation`, `change_member_role`, `remove_workspace_member`, `transfer_workspace_ownership`, `delete_business_workspace`, `workspace_member_directory`. A shared guard returns `42501` for non-members whether or not the workspace exists, and `22023` for personal workspaces.
- **Role rules chosen here (confirm or change):** the owner manages admins, operators and viewers. Admins manage operators and viewers only, and cannot invite or promote admins. Nobody changes their own role. The owner role moves only through `transfer_workspace_ownership`. The owner cannot leave without transferring or deleting. Personal workspaces have no members other than their owner.
- **Invitations:** addressed to an email, single-use, expire after 7 days, and a new invitation to the same address replaces the old one. Acceptance requires the signed-in account's own email (`auth.users.email`) to match. Every acceptance failure returns the same error. The function returns a token; nothing is emailed.
- **Member emails** are visible only to owners and admins through `workspace_member_directory`.
- **Deliberately not done:** assigning gallery rows to a business workspace. Storage paths and policies are still owner-based, so teammates could not open an operator's file. Gallery triggers still force personal workspaces. This moves to Phase 5 with workspace-based Storage paths.
- **Debt for Phase 5:** deleting a workspace cascades rows but not Storage objects; `delete_business_workspace` must clean files first once business content exists.
- **Open:** how invitations are delivered (email versus a copied link), a limit on business workspaces per account, and how a person who has not signed up yet accepts an invitation.
- Tests: `supabase/tests/database/business_workspaces.test.sql` (84 assertions). A deliberate weakening of the permission table was caught by the suite.

## Phase 4 frontend status (2026-12-02)

A thin Business area is built on the Phase 4 functions and verified locally in a browser (create a workspace, invite, accept as the invited account). **Deployed to `https://ephemora.vercel.app` and verified there on 2026-12-02:** a business workspace was created in one account, a member was invited, and a second account accepted it. Deployment needed a `vercel.json` rewrite (direct loads of `/business`, `/invite/…`, `/share/…` and `/login` returned 404 without it) and the Supabase Auth Site URL and redirect URLs set to the live address.

- **Routes:** `/business` (team and settings) and `/invite/<token>`. A signed-in user sees a quiet **Business** link in the header; the creation journey and My gallery are unchanged, and saving still always goes to the personal gallery.
- **Code:** `src/platform/workspaces/` (API wrapper, provider, permission mirror used for UI hints only) and `src/features/team/`. The database re-checks every action.
- **Invitations are copied links.** Ephemora does not send email. The inviter copies the link and sends it; it works only for the invited email address and expires after 7 days. A remembered invite survives a sign-in redirect in `sessionStorage`.
- **Workspace switching** is a select on the Business page, which lists business workspaces only; the personal workspace is My gallery.
- **Not built:** a save-destination choice on Export (nothing to choose until Phase 5), events, branding, and a leave-workspace path for the owner other than transfer or delete.

## Phase 5 status: database layer (2026-12-02)

Implemented and verified locally in `20261202160000_business_events.sql`; **not applied to hosted, and no frontend yet.** Design confirmed in a Q&A session before any code.

- **Events:** `events` (name up to 60, optional date, optional client name up to 80, status `active` or `archived`). Each event owns exactly one gallery: a `gallery_folders` row with a unique `event_id`, created by `create_event` and renamed with the event. Owners and admins manage events (`create_event`, `update_event`, `set_event_status`, `delete_event`); operators run active events; viewers read.
- **Business photos** belong to the workspace (`workspace_id`); `owner_id` records the uploader. Files live in the existing private bucket under `<workspace_id>/…`. Personal photos keep `<user_id>/…` paths and owner-based access. Members with `content.read` read; `content.write` uploads; owners and admins delete any photo; operators delete only their own.
- **No moves** of business photos between galleries. A personal photo cannot be moved into an event gallery.
- **The database chooses `workspace_id`** from the event gallery or the person's personal workspace. Clients never set it. Business photos can enter only through an active event.
- **Replaced constraints:** the owner-composite foreign keys on creations and shares became workspace-composite, and the path checks accept either prefix, so a teammate's photo can live in a shared gallery. The owner-only RLS policies now apply to personal rows only, so a member who is removed keeps no access to what they uploaded.
- **Limits:** personal stays at 25 per person and no longer counts business uploads. Business workspaces get an interim 500 photos each, **Open** until entitlements.
- **Deleting** an event or workspace is blocked while it holds photos (`55006`), so no Storage files are orphaned. A trusted cleanup function remains Open.
- **Sharing:** only owners and admins create business links (`galleries.manage`). `shared-gallery` now finds photos by workspace and still returns only the event name and photos (never the date or client name).
- **My gallery** (`gallery_page`, `gallery_overview`) lists personal photos only.
- **Accounts:** a business owner cannot delete their account (`delete-account` returns 409 before clearing anything). Business photos from a deleted uploader pass to the workspace owner. A workspace is no longer deleted when its creator's account is (`created_by` is now `ON DELETE SET NULL`).
- **Existing test changed:** in `isolation.test.sql`, sharing another user's photo is now rejected by RLS (`42501`) instead of the old owner foreign key (`23503`). The outcome is unchanged; only the error code differs.
- **Frontend work this implies:** `saveCreation` counts rows visible to the user to enforce the personal limit and must count personal rows only; `deleteMyAccount` needs to show the 409 message; the Business page needs an Events tab and the Export page a "Save to" choice.
- Tests: `events.test.sql` (92 assertions) and `tests/events-api.test.mjs` (12 API tests through the real Storage API and Edge Functions). Weakening one rule was caught by four assertions.

## Phase 5 status: frontend (2026-12-02)

Built and verified locally in a browser, then **deployed to `https://ephemora.vercel.app` and verified live by the project owner on 2026-12-02** (the Phase 5 migration and both Edge Functions were applied to hosted first). Local run: an owner created a business workspace and an event, saved a photo into it from the Export screen, saw it in the event gallery (and not in My gallery), created a client link, and opened that link signed out to see the event name and photo only.

- **Business page:** a third tab, **Events**, is the default. It lists events newest date first. Owners and admins create, edit, archive and reopen, and delete events; every member opens an event's gallery. Photos load in pages with signed thumbnails; a viewer downloads, and deletes where permitted (owners and admins any photo, operators their own).
- **Export:** a **Save to** choice appears only when the person can upload to an active event; it defaults to My gallery, and capture, editing and PNG export are unchanged. If the lookup fails, the choice stays My gallery.
- **Client link:** owners and admins create and stop it from the event page.
- **My gallery** stays personal: its share count is scoped to the personal workspace, and the personal save limit now counts personal photos only.
- **Account deletion** shows the server's message when a business owner is refused.
- Tests: 67 unit tests in total (new ones cover the save options, paging, event dates, storage paths, delete permission and error messages).
- Not built: moving or editing a business photo, showing who uploaded a photo, per-event operator assignment, branding, and the trusted file-cleanup function.

## Phase 6 status: database layer (2026-12-02)

Implemented and verified locally in `20261202170000_unified_gallery_access.sql`. The migration was applied to hosted by the owner and the frontend was merged to `main` (reported 2026-12-02; hosted policy counts and the `delete-account` redeploy were not reported back to me). Design confirmed in a Q&A session before any code.

- **Scope:** unify behavior, not names. `gallery_folders`, `gallery_creations` and `gallery_shares` keep their names (a "gallery" is a `gallery_folders` row), no new tables were added, and `domains` waits for Phase 8. No `created_by` column was added: `owner_id` is documented as the uploader and can be revisited when it can be dropped.
- **One rule set:** the separate personal (owner-based) and business (membership-based) policies were replaced by membership-based ones for every row. Folders: one read rule and one personal-management rule. Photos: read, save, update and delete. Shares: one rule (owners and admins, which includes a person's own personal workspace). A person owns their personal workspace, so personal behavior is unchanged.
- **What still differs:** a business gallery exists only as an event gallery (`create_event`) and cannot be edited or deleted directly, a business photo can enter only an active event and is never edited or moved, and personal galleries and photos stay free-form. New helper: `is_business_workspace`.
- **Storage:** no new policy was needed. The Phase 5 rules already accept `<workspace_id>/…` for any member, including a personal workspace, so new personal files can use the personal workspace id. Legacy `<user_id>/…` files keep working through the legacy rules, and nothing is moved or deleted. Moving legacy files and dropping those rules is **Open** and unscheduled.
- **Account deletion:** `delete-account` now clears files under both the personal workspace id and the user id.
- **Tests:** `galleries.test.sql` (46 assertions, mostly characterization tests for personal behavior) and `tests/galleries-api.test.mjs` (7 API tests through the real Storage API and Edge Functions). No existing test changed, not even an error code. Weakening three rules was caught; a fourth weakening (allowing photo edits in business workspaces) exposed a missing assertion, which was added and then caught.
- **Frontend (built and verified locally in a browser; not deployed):**
  - **Shared pieces:** one `PhotoGrid` and one `PhotoViewer` now serve My gallery and event galleries. My gallery's behavior was pinned first with 25 characterization tests written against the unchanged code; they passed unchanged after the refactor. Event galleries gained photo-to-photo navigation.
  - **Personal saves:** new personal photos are stored under the personal workspace id when it is known, and under the older per-person path otherwise, so saving never waits on workspace data. Checked in the browser: the saved photo's files sit under the personal workspace id, and My gallery reads them back.
  - **Links tab:** owners and admins see a fourth tab, **Links**, listing every active client link (event or single photo) with when it was created and whether its event is archived, with Copy link and a confirmed Stop sharing. Operators and viewers never see the tab. The Business interface still offers links for whole event galleries only.
  - **Also fixed:** the duplicated photo count in template subtitles (U9) was fixed in the earlier hardening pass and shows correctly here.
  - Tests: 170 unit and component tests in total. Weakening three new rules (Links tab for everyone, personal files ignoring the workspace prefix, Stop sharing doing nothing) each failed the right tests.

## Phase 7 status: branding (2026-12-02)

Built and verified locally in `20261202180000_branding.sql`, the `shared-gallery` function and the frontend; **not applied to hosted, not deployed.** Design confirmed in a Q&A session before any code.

- **What a business can brand:** a logo, one accent colour and a welcome message (200 characters). Nothing else (no fonts, themes or cover images). The workspace name is the display name.
- **Where it shows:** only on client share pages (`/share/<token>`) for a business workspace's galleries and single photos. Personal shares and the app itself keep the Ephemora look. "Powered by Ephemora" is on every branded page; rules for removing it wait for Phase 9 entitlements.
- **Layering:** event message, then workspace default, then Ephemora default. The only per-gallery override is the welcome message (`events.welcome_message`); the logo and colour are workspace-wide.
- **Data:** one table, `workspace_settings` (members read; written only through `update_workspace_branding` and `set_workspace_logo`, which need `branding.manage`, so owners and admins). Hex colours are validated and stored lower-case. `set_event_message` needs `events.manage`. A missing row means Ephemora defaults; nothing was backfilled. Personal workspaces are refused (22023).
- **Logo storage:** a new private bucket, `workspace-branding`, 1 MB, PNG/JPEG/WebP only (no SVG, which can carry scripts). One fixed file name per workspace (`<workspace_id>/logo`), so a new upload replaces the old one. Members read; owners and admins upload, replace and remove.
- **Public response:** `shared-gallery` adds `brand: { name, accent, welcome, hasLogo }` for business shares (`null` for personal ones) and serves the logo at `?token=…&asset=logo`. The token is checked on every request, responses are `no-store`, and stopping a link stops its logo too. Nothing else about the workspace is exposed.
- **Frontend:** a branding section in Business → Settings (colour picker and hex field, message with a counter, logo upload and remove, and a live preview); operators and viewers see a read-only note. The event welcome message is in the **Edit event** dialog only. The client page uses a shared `BrandBand`.
- **Deviation from the plan:** the plan said the editor would block colours that fail 4.5:1 contrast. Text on the band is chosen automatically as black or white, and the better of the two always reaches at least 4.5:1, so no colour can fail; this is tested across a colour grid. The editor therefore validates the format only. The share page has no buttons yet, so the accent colours the band only.
- **Tests:** `branding.test.sql` (65 assertions), `tests/branding-api.test.mjs` (10 API tests through real Storage and the Edge Function), and 41 frontend tests (colour logic, the share page, Settings branding, the event dialog). Storage refuses direct SQL deletes, so removing the logo is covered by the API tests. Weakening three database rules and four frontend rules was caught (one frontend weakening, text colour, first slipped through because the test colour was dark; a light-colour case was added and then caught).
- **Browser check (local stack):** saved branding in Settings, set an event message, created a client link and opened it. The page showed the accent band, business name, the event message instead of the workspace one, and "Powered by Ephemora". **Not checked:** logo upload in a browser (the tool could not upload a file; covered by API and component tests), phone width (the window resize did not change the viewport), real devices, screen readers.
- **Not built:** hosted deployment, removing the Ephemora credit, per-gallery logo or colour, cleaning up logo files when a workspace is deleted (the trusted file-cleanup function is still **Open**), and the event message on the Create event dialog (edit only).

## Phase 8 status: custom domains (2026-12-02)

Built and verified locally in `20261202190000_custom_domains.sql`, the new `verify-domain` function, a change to `shared-gallery`, and the frontend; **not applied to hosted, not deployed, and not tried against a real domain** (no subdomain was available). Design confirmed in a Q&A session before any code.

- **What a custom domain serves:** only that workspace's client share pages (`/share/<token>`). On that host the app, sign-in, galleries and Business pages never load (no auth or workspace data is requested); any other path shows "This address only shows shared galleries". The same token keeps working on the Ephemora address.
- **Shape and limits:** subdomains only (at least three labels), one domain per business workspace, a hostname belongs to one workspace, managed by owners and admins (`branding.manage`). Refused: apex domains, `*.vercel.app`/`vercel.dev`, `*.supabase.co`/`.in`, localhost and reserved suffixes (`local`, `internal`, `invalid`, `example`, `test`), IP addresses, ports and paths. Available to every business workspace for now; Phase 9 can gate it.
- **Data:** one table, `workspace_domains` (workspace, host, challenge, `pending`/`verified`, times, last error). Owners and admins read it; there are no direct writes. `add_workspace_domain` and `remove_workspace_domain` need `branding.manage`. `record_domain_check` is callable only by the service role, so a browser can never mark a domain verified.
- **Verification:** the owner adds a TXT record `_ephemora-challenge.<host>` (a random 32-character value) and a CNAME to `cname.vercel-dns.com`. **Check now** calls `verify-domain`, which reads the row as the caller (RLS limits it to owners and admins), looks both records up over DNS-over-HTTPS (Cloudflare by default) and records the result. A failed check takes a verified domain out of service. A resolver outage returns 502 and changes nothing. Checks are limited to one per 5 seconds per domain. There is no background re-checking: a domain whose record later disappears stays verified until someone checks again.
- **Enforcement:** pages on a custom host send `host` to `shared-gallery` (on Ephemora's own hosts nothing extra is sent). For a non-Ephemora host the function requires a verified domain for that host that belongs to the link's own workspace, otherwise 404. This covers the page data, thumbnails and the logo. The token is still required and checked every time, so the host never widens access; it stops one business's domain showing another business's gallery. Ephemora's own hosts are `localhost`, `127.0.0.1`, `*.vercel.app` and any in the function's `APP_HOSTS` setting (frontend: `VITE_APP_HOSTS`).
- **Links owners copy:** the Links tab, the event Share panel and its QR code use the verified domain (`https://<host>/share/<token>`). Only owners and admins look the domain up.
- **Frontend:** a Custom domain section in Business → Settings (add, DNS records to copy, Check now, remove with confirmation); `CustomHostApp` for custom hosts; `isAppHost` in `platform/hosts.ts`.
- **Connecting a verified domain to hosting (manual, by the Ephemora team):** Vercel must also know the domain or it will not load or get a certificate. After a workspace shows **Verified**, open the Vercel project's Settings → Domains, add the same hostname, and wait for Vercel to issue the certificate. Automating this with the Vercel API (a token stored as a Supabase secret) is **Open** and was left out on purpose: it adds a secret and could only be tested against a mock. If Vercel gives a project-specific CNAME target, set `DOMAIN_CNAME_TARGET` on the function and `VITE_DOMAIN_CNAME_TARGET` in the frontend so the instructions and the check agree.
- **Tests:** `domains.test.sql` (60 assertions), `tests/domains-api.test.mjs` (16 API tests against a stub DNS resolver, covering who can add and verify, TXT-only and wrong-CNAME cases, rate limiting, resolver outage, record removal, host enforcement for another workspace's link, unknown hosts, Ephemora hosts and freeing an address) and 53 frontend tests (host and URL logic, Settings panel, custom-host screen, share page host parameter, link addresses). Weakening four function rules, three database rules and five frontend rules was caught every time.
- **Browser check (local stack):** `photos.lvh.me` (a public name that points to 127.0.0.1) with a throwaway DNS stub: added the domain from Settings with a pasted `https://Photos.lvh.me/` (cleaned to `photos.lvh.me`), saw the two records, ran Check now and got Verified. The event's share link and QR code then used `https://photos.lvh.me/share/…`; on the custom host the branded gallery loaded without the app header, another business's link said "no longer available", and `/business` showed only the notice. **Not checked:** a real domain, real DNS or Vercel, certificates, phone width, real devices, screen readers.
- **Local setup note:** the API tests need the git-ignored `core/backend/supabase/.env` with `DNS_RESOLVER_URL=http://host.docker.internal:54399/dns-query`, which `config.toml` passes to the function (`[edge_runtime.secrets]`), and a stack restart; a new function also needs a stack restart. The CLI had pinned PostgREST `v17.1` (not published) in the git-ignored `supabase/.temp/rest-version`; it was set to the locally available `v16.6` to start the stack. Nothing hosted was touched.
- **Not built:** automatic Vercel attachment, apex domains, several domains per workspace, scheduled re-verification, per-gallery domains, and an entitlement limit (Phase 9).

## Phases

1. Audit. 2. Stabilize and verify. 3. Personal workspaces and backfill. 4. Business workspaces, membership and roles. 5. Events and event galleries. 6. Unify gallery ownership and sharing. 7. Branding and white-label. 8. Custom domains. 9. Entitlements and billing.
