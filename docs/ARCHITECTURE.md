# Architecture

**Status: working draft.** Keep the first complete journey in the browser. Add remote services only when a feature requires them.

## Current repository

- `core/frontend` contains the Vite, React, TypeScript, and Tailwind application. The photo journey remains browser-local; Supabase Auth is used only for optional account sign-in.
- `core/backend` is reserved for future trusted server-side operations. Browser auth configuration and calls belong in `core/frontend` because Vite compiles that app and exposes only the Supabase publishable key.
- The frontend stores the Supabase session through the Supabase client. Never put a service-role key in a `VITE_` variable or browser bundle.

## Proposed first-release boundary

```mermaid
flowchart LR
  Person --> UI[React UI]
  UI --> Templates[Template catalog]
  Templates --> Session[Session state]
  UI --> Session
  UI --> Camera[MediaDevices adapter]
  Camera --> Session
  UI --> Upload[Local file input, proposed]
  Upload --> Session
  Session --> Renderer[Composition renderer]
  Renderer --> Download[Browser download]
```

The browser owns the template selection, camera stream, any locally uploaded images, edits, rendering, and download. A session model tracks the selected template, captured or uploaded slots, and edit choices. Treat raw images as short-lived data; release camera tracks and object URLs when no longer needed. The upload path is proposed and still needs a release-scope decision.

**Implemented capture clip boundary:** A camera-filled slot may pair its still photo with a silent countdown clip. An uploaded slot has a still photo only, and a camera slot may also lack a clip if recording fails. One composition clip represents all slots in the finished template and is downloaded separately from the PNG. Recording, playback, composition, and download stay in the browser. Capture clip URLs are released with their slot on replacement, removal, or session reset. Browser compatibility beyond the local Edge pass remains **Open**.

**Planned extension:** Keep timer length with the selected template's capture state and camera source/orientation with each captured slot. One template has one current timer setting, which can change between captures; another template can choose separately. The session records the timer each clip was captured with, per slot, so the video export uses the longest clip. Camera direction is a session preference for the next shot, while the direction used for an existing shot stays with that slot. This lets front and back captures coexist without changing old photos or clips when the camera switches. Bundled font files are local application assets; store stable font IDs in edit settings and resolve them through one catalog for DOM preview, PNG canvas rendering, and composition video rendering. No photo or clip needs a server for these features.

Each capture clip mirrors its still. Replacing a slot replaces both its photo and any clip. A composition clip is generated only if at least one slot has motion. It runs the capture clips simultaneously for roughly three seconds, holds still-only slots static, and applies the same frame and edits as the PNG. The intended device scope includes current desktop Chrome, Edge, and Firefox, Android Chrome, and iPhone Safari; recording support and format must be verified on those targets before implementation is considered complete.

Capture clips have the same lifetime as session photos and are released on replacement or reset.

**Session persistence (decided 2026-12-04).** The in-progress session (photos, clips, edits, the open template, timers) is kept in the browser's own IndexedDB (`ephemora-session`) so a refresh or a closed tab does not lose it. This stays on the device: nothing is sent to a server, so the rule that photos leave the browser only on an explicit Save or share action still holds. `features/session` holds it: `sessionSnapshot.ts` converts between the live session (object URLs) and what is stored (Blobs) and drops data for templates that no longer exist or changed shape; `sessionStore.ts` is the thin IndexedDB layer; `useSessionPersistence.ts` restores once at startup and saves 1.5 seconds after the last change. Safety rules: nothing is saved or deleted until the restore attempt has finished; if the saved session cannot be read it is left alone for that visit; a session with no photos is not kept, and emptying it deletes the saved copy; a saved session expires after 7 days; the return from sign-in restores its own draft and skips this restore. Start over and Clear saved photos delete the copy immediately. If storage is full or blocked, a notice says the photos are still here but will not survive a refresh. Only the latest session is kept, so two tabs overwrite each other (last writer wins), and a refresh within 1.5 seconds of a change can lose that change. Composition video is generated locally on demand for download; it is not persisted in the session. PNG export remains independent of video export so a video failure cannot prevent the still download.

The composition video uses 720 px width at the template aspect ratio and about 30 fps. Browser capability detection chooses MP4 (H.264) where the browser can record it, because iPhones and iPads cannot play WebM, and falls back to WebM only where MP4 recording is unavailable (for example Firefox). The download extension matches. Converting WebM to MP4 in the browser would need a large encoder library and is not done. A claimed format may still fail during recording, so the photo-only and PNG-only recovery paths remain available.

## Boundaries

| Boundary | Responsibility | Guideline |
| --- | --- | --- |
| UI | Screens, controls, feedback, navigation | Present state and invoke actions; keep browser API details elsewhere. |
| Template catalog | Categories, stable IDs, slot count and geometry, default appearance | Supply a starting point independent from a person's later edits. |
| Session model | Valid steps and photo/edit data | Make invalid transitions visible and testable. |
| Camera adapter | Permission, stream lifecycle, device errors, capture | Isolate `MediaDevices` calls for focused tests and recovery. |
| Local file input | Validate and decode chosen images | Fill the same image slots as camera captures if upload is included. |
| Composition renderer | Combine images, template geometry, frame, effects, and text into pixels | Use the same input model for preview and export to reduce surprises. |
| Persistence/sharing | Future accounts, storage, and links | Introduce only after retention, access, and deletion rules are decided. |

## Data and privacy

The first release should process photos locally. Camera permission is browser-controlled and requested only at the capture step. Download is an explicit action. A shareable selection URL may contain only public category and template IDs, never image data. If a later feature sends an image to a server, the UI must make that action clear and the architecture must define who can access it, how long it stays, and how it is deleted.

Do not put service credentials in client code. Public client configuration, if later needed, belongs in environment variables with a checked-in example file; secrets belong in the service environment.

## Authentication boundary

Supabase Auth is an optional identity layer. The current frontend supports email/password signup and sign-in plus Google OAuth. Signup metadata includes first name, last name, and username; account profile persistence and username uniqueness are not implemented. Sign-in and signup render in a modal over the app; OAuth and email confirmation return to `/login` to reopen that modal. The photo journey remains available without an account, and photos are not sent to Supabase.

**Agreement to the Terms and Privacy Policy.** Sign-up with an email address requires the agreement checkbox, and `signUp` stores `terms_version`, `privacy_version` and `terms_accepted_at` in the new account's Auth user metadata, so no table or migration is involved. The versions come from `features/legal/legalContent.ts`. The text is a draft pending the owner's review (see [Legal review](legal-review.md)). Google sign-in does not record acceptance, accounts created earlier have no record, and there is no re-acceptance flow when a version changes.

**Session lifetime.** The Supabase client keeps the session in this browser, refreshes the access token before it expires, and shares the session across tabs. Those settings are spelled out in `supabaseClient.ts` so a library default change cannot alter them silently. On top of that, `authFetch.ts` wraps the client's requests: a signed-in request that returns 401 gets one refresh and one retry (concurrent failures share a single refresh, and a token another request already refreshed is reused). If the refresh is refused, the session is cleared locally and `AuthProvider` shows a banner saying the person was signed out and their photos are still there, with a Sign in button. If the refresh fails only because the network is down, nobody is signed out. A sign-out the person chose (the Sign out button, deleting the account) shows no banner. The in-progress photo session lives in React state and is never touched by any of this; the Export draft held in IndexedDB for sign-in returns the person to the same creation. A streamed upload body cannot be replayed, so it is not retried; the next attempt uses the fresh token. Limit: only HTTP 401 is treated as an expired session.

The frontend reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from `core/frontend/.env.local` and connects directly to the hosted Supabase project during development. Keep `.env.local` ignored and commit only `.env.example`. Configure the Supabase Site URL and allowed redirect URLs for each deployment, and configure Google's OAuth callback to the Supabase project's `/auth/v1/callback` endpoint. The Supabase publishable key is intended for browser use; a service-role key is not.

## Future service boundary

The gallery/sharing phase uses the existing Supabase project for private gallery records and image storage, adding trusted server code where sharing or account deletion requires it. Keep the client-facing operations explicit, such as `saveCreation`, `listCreations`, and `deleteCreation`, so the browser-only flow does not depend on cloud availability. An online save happens only after Save to gallery is confirmed. Creations remain private by default; view-only image and folder links remain active until revoked. Deleting a creation must remove its PNG and thumbnail and disable sharing. Account deletion must also remove saved images, folders, and share links. Private access is enforced with owner-scoped database and Storage policies; sharing access still needs a trusted boundary.

**Gallery implementation (deployment pending):** `core/backend/supabase/migrations/` creates owner-scoped folder, creation, share, and custom-asset tables plus private Storage buckets and row-level policies. The database enforces 25 saved creations; the gallery bucket enforces 25 MB PNGs. The browser renders and uploads a finished PNG and thumbnail only after Save to gallery. Share tokens live in owner-only records; the public `shared-gallery` Edge Function checks the token on every metadata and image request and uses no-store responses, so revoked links cannot request images again. The `delete-account` function verifies the caller, removes their Storage objects, then deletes their Auth user so database rows cascade. Neither function exposes the service key to the browser.

For redirect-based sign-in from Export, the current photo, clip, and edit data are temporarily stored in this browser's IndexedDB and restored after the redirect. This local draft is removed after restoration; it is never sent to Supabase by signing in. A person still confirms Save to gallery after returning.

## Tenancy direction (approved, not built)

The target is workspace-based multi-tenancy in the existing Supabase modular monolith: workspaces own content, membership and fixed roles are enforced in Postgres RLS and Edge Functions, and workspaces are save destinations that camera, editor and export never depend on. Today ownership is `owner_id` on gallery tables and `<user_id>/` Storage paths; those stay until a verified replacement exists. Details and phases are in [ADR 0001](adr/0001-workspace-tenancy.md). Local verification of RLS and Edge Functions is described in [core/backend/README.md](../core/backend/README.md).

## Open decisions

- Whether the project needs a custom backend or only managed services for later features.
- Whether enterprise SSO (such as SAML) is needed; the current Google OAuth integration is social login, not enterprise SSO.
- Image representation during editing and maximum in-memory image size.
- Whether local draft persistence is useful, and its privacy implications.
- Production verification of gallery access policies, share revocation, and account deletion. The intended semantics are settled in [Features](FEATURES.md); the Supabase migrations and functions have not yet been exercised against the hosted project.
