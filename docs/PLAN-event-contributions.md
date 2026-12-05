# Implementation plan: approved business access and event contributions

**Status:** Proposed (2026-12-05). Working draft. It sequences the work proposed in [ADR 0003](adr/0003-event-guest-contributions.md) (signed-in contributions to an event gallery) and [ADR 0004](adr/0004-approval-gated-business-access.md) (approval-gated business access). Neither ADR is accepted yet, and nothing here is built. Where a phase depends on an **Open** item in an ADR, it says so.

Verification follows [Coding](CODING.md). Each phase ends with a report of what ran and what did not.

## Order and why

1. **Prerequisites** come first because a public write path must not ship on top of access policies that were never checked on the hosted project (see [Audit](AUDIT.md)).
2. **Approval gate** comes before contributions. It is small, it limits who can create events at all, and it protects storage and email costs while there is no billing.
3. **Email one-time codes** come before the participant flow, which depends on them.
4. **Contribution database layer** comes before any screen, as in Phases 4 to 8 of ADR 0001.
5. **Host screens** before **participant screens**, so a host can configure and stop an event before anyone can contribute.
6. **Hosted rollout** last, with the hosted checks written down before they are run.

## Phase A: Prerequisites

- Apply and verify on the hosted project the migrations that are only local today: branding (Phase 7) and custom domains (Phase 8). Run the CLI migration history repair noted in ADR 0001.
- Verify hosted gallery access policies, share revocation and account deletion, which [Architecture](ARCHITECTURE.md) lists as not yet exercised on the hosted project.
- Resolve audit finding S1 (shared images cacheable for 5 minutes). Contributions make revocation more important, so decide on `no-store` for images.
- Choose and configure an email-sending service, with its own sender address, replacing the default Supabase sender. Both ADRs need it.
- The numbers are settled in ADR 0003 (decisions 9 and 15) and ADR 0004. Create the environment settings for the platform safety limits, with an example file that lists names only, and the platform settings in Ephemora for the defaults (default event cap, default expiry, workspaces per approved account).
- Raise the business workspace photo limit from 500 to 2,000 and make it a platform setting that the database reads. This needs a migration and tests.

**Done when:** the hosted project matches the repository's migrations, the hosted access checks have been run and their results recorded in [Audit](AUDIT.md), and a test email can be sent from the chosen service.

**Status (2026-12-05): partly done.**
- Built in the repository: `20261205100000_platform_settings.sql` (a `platform_settings` table that clients cannot read or write, seeded with the defaults, and the business workspace photo limit raised from 500 to 2,000 and read from that table), `platform_settings.test.sql` (15 assertions), a changed limit test in `events.test.sql` (it now lowers the setting first, so it also proves the trigger reads the setting), the service-role grant and its test, `supabase/.env.example` (names only), and a README note on editing settings.
- **Verified locally:** after `supabase db reset` on the local stack, `supabase test db` passed all 432 assertions in 10 files (the earlier 417 plus the 15 new ones). The limit test in `events.test.sql` now lowers the setting to 40, a number that is neither the default nor the old 500. Replacing the settings reader with one that ignores the table made 6 assertions fail (1 in events, 5 in platform settings), and a fresh reset passed again. The frontend Export page tests passed (8). Not run: the API tests in `core/backend/tests` (they need the Edge Function runtime, and nothing in them touches this change) and the full frontend suite.
- **Hosted:** the project owner reports applying this migration to the hosted project on 2026-12-05. I did not check it there. Confirm with `select key, value from public.platform_settings;` and a policy check that `anon` and `authenticated` cannot read the table.
- **Still to do, and needs the project owner:** apply the pending migrations on the hosted project (branding, custom domains, service-role grants and this one) and repair the CLI migration history; run and record the hosted access checks; decide on audit finding S1; choose and configure the email service and add its names to `.env.example`.

## Phase B: Approval gate (ADR 0004)

Database
- Business access requests (business name, contact, intended use, status, reason when declined, times) and the list of administrators.
- An approved flag on the account that clients cannot write.
- `create_business_workspace` refuses unapproved accounts.
- Functions to submit a request, read the user's own requests, and let administrators decide.
- A one-time backfill that marks the owners of existing business workspaces approved. Check what exists on the hosted project first; this is **Open** in the ADR.

Frontend
- The Business button stays visible to every signed-in user. For an unapproved user it opens the request screen with the form and the current state. Approved users and members of a business workspace open the Business area as today.

Email
- The user is emailed the outcome. Administrators are emailed when a request arrives.

**Tests:** pgTAP for the rules listed in ADR 0004 (unapproved account cannot create a workspace; client cannot set the flag or status; administrators are distinct from workspace owners; removing approval leaves existing workspaces working). Component tests for the request screen states. Deliberately weaken each rule and confirm a test fails, as in earlier phases.

**Done when:** an unapproved account is refused by the database and sees the request screen, an approved account works as before, and both emails arrive.

**Status (2026-12-05): built except the emails; not applied to hosted.**
- **Database:** `20261205110000_business_access.sql` adds `business_access_requests`, `business_access` (a row means approved) and `platform_admins`, none readable or writable by clients. `submit_business_access_request` and `my_business_access` are the only client entry points. `create_business_workspace` now refuses an unapproved account (`42501`) and one at its limit (`53400`, read from the `max_business_workspaces` setting, 3). A trigger stamps the decision time, refuses to change a decided request and creates the approval when a request is approved. A declined request must carry a reason. The migration approves the owner of every existing business workspace.
- **Frontend:** the Business button is unchanged (visible to every signed-in user). Behind it, a person with no workspace and no approval sees the request form, a waiting request, or the decline reason with the form again. "New business workspace" shows only to approved people, and invited members work without approval.
- **Verified locally:** `supabase db reset` then `supabase test db`: 478 assertions pass (43 new in `business_access.test.sql`, plus changed `business_workspaces` and `service_role` tests). Removing the gate from `create_business_workspace` failed 6 assertions and removing the decision trigger failed 6; a fresh reset passed again. `npm test` in `core/backend`: 63 API tests pass, including a new one for the request flow, and the four files that create business workspaces now approve their test accounts first. Frontend: lint and build pass and all 474 unit and component tests pass (new tests for the API helpers, the request screen and the gate on the Business page). Showing "New business workspace" to everyone was caught by a test.
- **Not built:** the two emails (the outcome to the user, and a notice to administrators). They need the email service from Phase A, so the request screen says "the result will show here" for now and does not promise an email. `platform_admins` is only a list until then. A waiting period before reapplying is not enforced (still **Open**; recommended 7 days). The migration's backfill was not exercised with real data; the hosted check is in `core/backend/README.md`.
- **Not checked in a browser:** the request form and states were covered by component tests only. Not checked at phone width, with a screen reader, or against the hosted project.
- **Hosted:** the project owner reports applying `20261205110000_business_access.sql` to the hosted project on 2026-12-05. `select count(*) from public.business_access;` returned 3, which is the backfill approving the owners of the existing business workspaces. I did not run anything against the hosted project. The project owner also ran a grants query on the hosted project for the three new tables and `platform_settings`: `anon` and `authenticated` hold no privileges on any of them (no rows returned). Still to check there: the request screen in the deployed app.
- **Review requests** with the SQL in `core/backend/README.md`.

## Phase C: Email one-time codes (ADR 0003, decision 2)

- Offer sign-in with an emailed code. Keep the return to the same export and the local draft behavior.
- Codes are offered to people who arrive through an event link. Other sign-in is unchanged, and existing password and Google accounts still work.
- Phone codes are deferred (SMS has a per-message cost and there is no billing).

**Tests:** the sign-in dialog states (code sent, wrong code, expired code, resend limit) and the pending-export return. The existing sign-in and draft tests must pass unchanged.

**Done when:** a new person can sign in with an emailed code from the Export screen and land on the same export with their photo intact.

**Status (2026-12-05): built and verified locally; not switched on anywhere.**
- **Built:** `sendEmailCode` and `verifyEmailCode` in the auth provider (Supabase `signInWithOtp` with `shouldCreateUser`, and `verifyOtp` of type `email`); an `EmailCodeForm` (address step, then code step, with a 60-second resend countdown, pasted-code cleaning, and plain messages for a wrong, expired or rate-limited code); and an `offerEmailCode` option on the sign-in dialog that swaps the password form for the code form and back. A code sign-up stores the same terms-agreed record as a password sign-up.
- **Off by default.** Nothing passes `offerEmailCode` yet, because the event link that should turn it on arrives in Phase F. Until then nobody sees the option. Because the code form never redirects, a person who started on Export stays on it and keeps their photo, so no draft needs restoring.
- **Local settings:** `config.toml` now sets 10-minute codes and a template that carries the code and keeps the link, for both existing and new accounts. The stack needs a restart after this change.
- **Verified locally:** the real local auth service and Mailpit through `tests/email-code-api.test.mjs` (4 tests): a new address gets a code, signs in, and is created with the agreement record and a personal workspace; a wrong code is refused and a code works once; a code does not work for another address; an existing password account can sign in with a code and keeps its identity. All 67 API tests pass, the database tests pass on a fresh reset (478), and the frontend lint and build pass with all unit and component tests (new tests for the helpers, the form with its countdown, the sign-in dialog option and the auth provider). Offering the option to everyone, and not cleaning a pasted code, were each caught by tests.
- **Not done:** the hosted settings (dashboard steps in `core/backend/README.md`: both email templates, OTP length and expiry, and a custom sender, which is also an email-service prerequisite from Phase A). Not checked in a browser (the option is hidden until Phase F wires it), at phone width or with a screen reader. The privacy draft does not yet mention emailed codes (see [Legal review](legal-review.md)). Phone codes remain deferred.

## Phase D: Contribution database layer (ADR 0003)

- Per-event settings: contributions on or off, event-wide cap, expiry, **participants can delete their own photos**, approve first, and who sees the gallery.
- A `contribute` capability on event-gallery links, kept separate from the `view` link.
- Event participants: a record per event and user, with the ability to block a participant.
- The write path for participants is an Edge Function (ADR 0003, decision 14) that checks the link, the session, the participant record and the limits before it stores the photo. The function reports the active limits so screens show the same numbers (decision 16).
- Server-enforced limits: 10 photos per account per event, the event-wide cap, 25 MB per photo, allowed image types, a rate limit, and link expiry.
- Photos held for approval when that setting is on.
- Reporting a photo, and the rule that operators cannot delete participants' uploads.

**Tests:** pgTAP and API tests for each limit, for the participant and link rules, for blocked participants, for expired and stopped links, for the delete setting both ways, and for the rule that a participant never reads workspace data. Account deletion with participant photos behaves as ADR 0003 decision 11 says. Weaken each rule and confirm a test fails.

**Done when:** a participant account can add photos to one event only, within the limits, and every refusal returns a specific error.

**Status (2026-12-05): built and verified locally; not applied to hosted.**
- **Built:** migration `20261205120000_event_contributions.sql` and the `event-contribution` Edge Function.

  - *Data:* a settings row per event (on or off, cap, expiry, participants can delete, approve first, who sees the gallery) with its own `contribute` token, separate from the view link; a participants record with a block flag; photo reports; and two new columns on photos (`review_status`, `contributed`).
  - *Host actions* (owners and admins; operators are refused): switch on or off and edit settings (defaults come from the platform settings: cap 200, expiry event date plus 7 days), rotate the link, block or unblock a participant, list participants with their email and photo count, approve a held photo, dismiss a report.
  - *The function:* anyone can read what a link is for plus the limits in force; signed-in people add a PNG and its preview (checked from the file's first bytes, 25 MB cap, preview cap 2 MB, length required up front), see their own photos where the host allows it, and delete their own where the host allows it. It writes through service-only database functions (one lock per event so two quick uploads cannot both pass the cap) and undoes the row if a file cannot be stored. Every refusal has its own code: switched off, expired, event closed, blocked, account limit, event full, too fast for the account, too fast for the link, delete not allowed; the workspace photo limit shows as "event full".
  - *Held photos* never appear on the public view link (`shared-gallery` lists approved photos only), and cannot be fetched by id.
  - *Deleting:* owners and admins delete anything as before; an operator cannot delete a participant's photo; a contributor who later joins the team as an operator cannot get around the host's delete setting (the table rule excludes contributed photos).
- **Verified locally:** 559 database assertions on a fresh reset (new `contributions.test.sql`, 76, and the service-role grants) and 83 API tests (new `contributions-api.test.mjs`, 16: refusal order, limits and pacing, cap raised and lowered, expiry, closed event, blocking, held photos and the view link, who sees what for each setting, deleting both ways, reports, rotating the link, no direct table, file or function access for a participant, and account deletion handing photos to the workspace owner). Removing the PNG check and removing the held-photo filter each made tests fail, then were restored.
- **Local limits:** the local `supabase/.env` (git-ignored) sets 3 photos per account, a 1-second pace and 300,000 bytes so the tests run quickly; `config.toml` passes the `CONTRIBUTION_*` names to the function. Restart the stack after changing them.
- **Not done:** hosted rollout (migration, `npx supabase functions deploy event-contribution` and a redeploy of `shared-gallery`, then the `CONTRIBUTION_*` secrets if the defaults are not wanted). The weakening check for the operator-contributor delete rule is by reasoning, not a test (an operator cannot become a contributor through the function unless they were first a participant). Storage deletes by a contributor who became an operator are not blocked at the file level. Report from the public view page is still **Open**.

## Phase E: Host screens

- Event settings for contributions: switch, event cap and expiry (set on creation, editable later), delete setting, approve first, visibility.
- The contribute link and QR code, and the separate view link with its "anyone with this link can see all photos" warning.
- A participants list with who uploaded what, remove participant, and a queue of held and reported photos.
- Photo viewer shows the uploader to owners and admins.

**Done when:** an owner can create an event with a cap and expiry, turn contributions on, copy the link, see participants and remove one, all verified in a browser at desktop and phone width.

**Status (2026-12-05): built and verified by tests; not yet checked in a browser.**
- **Built:** a "Guest photos" section on the event page, shown to owners and admins only (operators and viewers do not see it and it makes no requests for them). It holds:
  - the settings form: on or off, the event photo limit (blank means the platform default, 1 to 500), the last day to add photos (blank means the default; the day ends at midnight UTC, matching the database), guests can delete their own photos, check photos before they appear, and who sees the gallery. It states the per-guest limit and the photo size from the upload function itself, so the screen cannot disagree with the server;
  - the guest link with a QR code, kept apart from the client link, and "Make a new link…", which asks first and says the old link and QR code stop working at once;
  - a guest list with email and photo count, and Block (asks first) and Unblock;
  - "Waiting for review": held photos with Approve and Delete, and guest reports with the reason, Dismiss and Delete. It stays hidden when nothing is waiting and photos are not held;
  - plain notes when the event is archived, the link has expired, or guest photos are off. Choosing "anyone with the client link" warns that everyone with that link sees every photo.
- The photo viewer tells owners and admins that a photo was added by a guest, by whom, and whether it is still waiting for approval.
- **Reuses** the existing `ChoiceGroup`, `Button`, `Input` and dialog components; no new styles or colours.
- **Verified:** lint and build pass and all 534 frontend tests pass, including 32 new ones (the day and limit rules, every state of the section, and who sees it). Showing the section to everyone, and blocking without asking, each made tests fail and were restored.
- **Not done:** a check in a browser at desktop and phone width, which this phase's "done when" requires, and a check with a screen reader. The guest link points at `/contribute/<token>`, which does nothing until Phase F adds that page, so the link must not be handed out before then. The screen offers 1 to 500; the server applies its own ceiling as well. The wording ("guest" for participant, "Waiting for review") is **Open** until the participant screens settle the language.

## Phase F: Participant screens

- The contribute link opens Ephemora with the event shown as a destination. The normal journey is unchanged until Export.
- Export shows **Save to [event name]** next to Download, with the notice about who will see the photo and whether the host allows deleting.
- Clear messages for each refusal: not signed in, limit reached, event full, link expired, link stopped, blocked.
- A participant sees their own photos where the event allows it.

**Tests:** component tests for each state, and the rule that capture, editing and download work without an account or a network.

**Done when:** a second account, with no workspace membership, saves photos to an event and is refused correctly at each limit.

**Status (2026-12-05): built and verified by tests; not yet checked in a browser or on a phone.**
- **Built:**
  - *The guest page* at `/contribute/<token>`: names the event, explains the two steps (make a photo, then sign in and save), says who will see the photo, whether the guest can delete it and whether the host checks first, and states the limits the upload function reports. "Make a photo" opens the normal journey with no sign-in; "Sign in first" is optional. The link is remembered for this browser tab, so a refresh or a Google sign-in redirect keeps it.
  - *Export:* when someone arrived through a guest link, a separate card, "Add to [event]", sits below Download. It repeats the notice, shows "You have added N of M", and saves through the upload function. A signed-out person sees "Sign in to add to [event]". The gallery save card is unchanged.
  - *Clear messages* for each case: switched off, expired, event closed, blocked, event full, the guest's own limit reached, too fast, too large, link no longer valid, not signed in, and no network (the photo stays on screen and Download still works).
  - *Own photos:* where the host allows it, the guest page lists their photos (fetched with their session as previews), marks the ones waiting for the host, and offers Delete (with a confirmation) only when the host allows deleting. When the host shows photos to the team only, it says so instead of listing them. With "anyone with the client link", it links to the gallery.
  - *Sign-in:* the emailed code is offered on the sign-in dialog only for people on the guest page or with a remembered guest link; everyone else signs in as before.
- **Verified:** lint, type check and build pass and all 597 frontend tests pass, including new tests for the guest page, the Export card in every state, the upload client, the wording, the remembered link and the app wiring (the guest link opens the event page, the emailed code is offered only through it, "Make a photo" starts the journey). A test also proves that downloading works for a signed-out person when the event cannot be reached. Saving in a state where the event is not open, not offering the code, and not sending the session were each made to fail tests, then restored. The upload function's refusals were already verified against the real local stack in Phase D.
- **Not done:** a run in a real browser and on a phone (the first end-to-end use of the guest page, Export card and function together), and a screen reader check. The "done when" statement (a second account with no membership saves photos and is refused correctly at each limit) is verified at the function level (Phase D API tests) and at the screen level with mocks, not yet through the real screens.

## Phase G: Hosted rollout

- Apply the migrations and deploy functions in order, verifying each step as in ADR 0001's phase notes.
- Run a rehearsal event with two or three real accounts and a real phone, including a stopped link and a removed participant.
- Record results in [Audit](AUDIT.md) and update [Features](FEATURES.md) and [Project status](PROJECT_STATUS.md).
- Only then change the ADRs from Proposed to Accepted.

**Status (2026-12-05): database and functions rolled out and checked; the rehearsal and the email settings are still to do.**
- **Done on the hosted project** (with the project owner's approval; full record in [Audit](AUDIT.md#hosted-rollout-of-event-contributions-2026-12-05)): migration history repaired; `20261202200000` (service-role grants, which the project had never received) and `20261205120000` applied; `event-contribution` and `shared-gallery` deployed; schema, privileges and function behaviour checked read-only and with smoke tests.
- **Left for the project owner or a joint session** (nothing here can be done from the repository):
  1. Authentication dashboard: both email templates (`supabase/templates/email-code.html`), 6-digit codes valid 600 seconds, and a custom sender (the built-in sender allows only a few emails an hour).
  2. Deploy the frontend (the guest page is not live until then), with the hosted URL and publishable key.
  3. Rehearsal with two or three real accounts and a real phone: an owner creates an event, sets a limit and last day, turns guest photos on and copies the link; a second account with no membership opens the link on the phone, makes a photo and saves it with an emailed code; check the host sees it with the uploader, then try each refusal (the guest's own limit, the event limit, the last day, switched off, blocked, a replaced link), held photos with the client link, the delete setting both ways, and account deletion.
  4. Record the results in the Audit, then change ADR 0003 and 0004 from Proposed to Accepted.
- **Open:** the outcome and administrator emails for business access (Phase B) also need the email service.

**Done when:** the rehearsal passes on the hosted project and its results are written down.

## Later

- Live slideshow for a venue screen (ADR 0003, decision 12).
- Phone one-time codes, once SMS cost can be covered.
- A template or frame an event can preselect so photos share one look.
- An administrator review page inside Ephemora, replacing the Supabase dashboard.
- Entitlements and billing (ADR 0001, Phase 9), which replace or supplement approval and set event and photo limits per plan.
- A trusted file-cleanup function for deleted events and workspaces, already listed as **Open** in ADR 0001.

## Risks

- **Email is a hard dependency.** Without a proper sender, outcome emails, administrator emails and codes will fail or be limited. Phase A must settle this first.
- **Accounts can be multiplied.** A person can create several accounts, so the event-wide cap and the stop control carry the real protection.
- **Participants cannot delete by default**, so the host owns removals. The Save screen must say so.
- **The workspace photo limit** is shared with participants' uploads. It is raised to 2,000, but a very busy business could still reach it.
- **Phase ordering assumes approval first.** If Phase B slips, Phases D to F can be built against test accounts, but must not be deployed publicly without the gate.
