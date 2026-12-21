# Ephemora — System Structure and Progress

_Snapshot: 2026-12-02, branch `dev`. Derived from the code and the working-draft docs; where they disagree, the code wins._

## 1. What it is

A browser-based photo-booth app. A person picks a template, captures or uploads photos, customizes, reviews, and downloads a PNG (plus an optional short composition clip). Everything works **locally with no account**. Signed-in users can optionally save finished creations to a private online gallery, organize them in folders, and share them by QR link.

## 2. System structure

```
lumiora/
├─ core/
│  ├─ frontend/                 React 19 + Vite 8 + TypeScript + Tailwind 4 (browser app)
│  │  └─ src/
│  │     ├─ app/
│  │     │  ├─ App.tsx, journey.ts       step state machine + URL routing (/, /create, /gallery, /share/<token>)
│  │     │  ├─ layouts/                  AppHeader, AppFooter, StepIndicator, BrandMark
│  │     │  └─ pages/                    Landing, ChooseLook, Capture, Customize, Review, Export, Gallery, SharedGallery
│  │     ├─ features/
│  │     │  ├─ templates/   catalog, layout geometry, selection hook, preview
│  │     │  ├─ camera/      useCamera, capture, clip recording, upload, photo session store, motion playback
│  │     │  ├─ editor/      edit settings, overlays (stickers/text), fonts, presets, canvas rendering, custom assets
│  │     │  ├─ export/      PNG download helper, composition video renderer
│  │     │  ├─ auth/        Supabase client, AuthProvider, LoginScreen (modal)
│  │     │  └─ gallery/     galleryApi, useGallery, viewer, share panel, dialogs, signed-URL cache, pending-export draft
│  │     └─ components/ui/  ChoiceGroup, tab navigation
│  └─ backend/                  No Node server; Supabase assets only
│     └─ supabase/
│        ├─ migrations/         5 SQL migrations (gallery schema, sharing, custom assets, upload-policy fix, scaling)
│        ├─ functions/          Edge Functions: shared-gallery (public view-only), delete-account
│        └─ config.toml
├─ docs/                        FEATURES, UI, ARCHITECTURE, FRONTEND, CODING, agents/*
├─ CONTEXT.md                   domain glossary
└─ AGENTS.md                    working rules
```

### Data flow

| Concern | Where it lives |
| --- | --- |
| Photos, clips, edits | The browser only: memory while editing, plus a copy in the browser's IndexedDB for up to 7 days so a refresh does not lose it (since 2026-12-04). Never sent anywhere unless the user chooses Save to gallery. |
| Rendering | Canvas in the browser (`renderComposition`, `drawCompositionFrame`, `renderCompositionVideo`). |
| Identity | Supabase Auth (email/password; Google shown only if the project enables it). Publishable key in `.env.local`. |
| Saved creations | Supabase Postgres (owner-scoped RLS) + private Storage buckets (PNG + thumbnail). |
| Sharing | Owner-only share tokens; public `shared-gallery` Edge Function validates the token on every request, no-store responses. |
| Sign-in mid-export | Draft held temporarily in browser IndexedDB, restored after redirect, then deleted. |

## 3. What is implemented

### Creation journey (local, no account) — implemented
- **Choose look:** categories and a template catalog (31 templates since 2026-12-04: 2/3/4-cut and jumbo and wide strips; portrait, square, instant film, postcard, landscape, widescreen, story; twelve frame templates; blank 1/2/3/4/6-photo). Selection reflected in URL params. Catalog signed off 2026-12-03; Surprise me picks within the active category.
- **Capture / upload:** camera (front/back, timer 0/3/5 s, mirrored capture) and local upload (JPEG/PNG/WebP ≤ 15 MB, batch decoding). Per-slot silent ~3 s capture clip recorded during the countdown; graceful fallback to stills.
- **Customize:** frame/background colors (10), filters (17), caption (30 chars), stickers (18) and movable text (drag, keyboard nudge, resize, rotate, recolor, remove; max 20 items), four font choices (bundled Cormorant Garamond, Inter, Caveat + original serif), and — new — uploaded background/sticker assets.
- **Review:** final composition with shortcut back to edit; clips autoplay/loop with Pause/Play and reduced-motion handling.
- **Export:** PNG (1200 px wide, `ephemora-<template-id>.png`) and composition video (720 px, ~30 fps, MP4/WebM), with separate retry paths.

### Framing, orientation, fonts and frame styles (2026-12-21)
- **Photo framing:** per-photo zoom, drag to reposition, align and reset in Customize (Photos tab); used by preview, PNG and video.
- **Orientation:** Vertical / Horizontal on Choose look turns any template's grid (or a single photo's shape).
- **Fonts:** 65 caption and text fonts (4 bundled + 61 Google Fonts loaded on demand) in a searchable picker.
- **Frame styles** on Choose look: Bare, Ephemora (wordmark + QR), Gallery mat, Stationery, Film, Soft, Keepsake, Deco.
- **Deployed 2026-12-21:** the `duet-frame` function, which now passes the orientation and frame style to a partner (signed-out calls still get 401; not yet tried with two real accounts). The privacy draft names Google Fonts (version 2026-12-21).

### Accounts and gallery (code complete locally, **cloud deployment pending**)
- Login/signup modal, `/login` and `/signup` deep links, sign-out in header.
- **Save to gallery** from Export (explicit action, limits shown: 25 creations, 25 MB each). Guests sign in and return to the same export.
- **My gallery** (`/gallery`): folders, All creations, move, rename, delete, download; keyset pagination, overview RPCs, cached thumbnail URLs.
- **QR sharing** for one image or a folder via `/share/<token>`; revocable; folder links show later additions.
- **Custom assets:** PNG/WebP backgrounds and stickers (≤ 5 MB, ≤ 4096 px/side), used in preview and exports.
- **Account deletion** removes images, folders, assets, share links, then the Auth user.

### UI shell
- Landing page, header (brand and theme switch; on phones the other actions are a bottom tab bar), avatar/user chip, slim footer, step indicator.
- 2026-12-03: shadcn/ui adopted across every screen, with a new brand system (rosewood action colour, photostrip mark, Inter + Cormorant) and shared journey layouts. See [ADR 0002](adr/0002-ui-library-shadcn.md) and [UI](UI.md#brand-system).

### Tests
Vitest unit tests exist for: template catalog, template selection, photo placement, upload batching, overlay logic, signed-URL cache. No component/e2e tests.

## 4. What is not done / open

| Area | Status |
| --- | --- |
| Hosted Supabase deploy (migrations, both Edge Functions) | **Pending.** The `custom_assets` and `fix_custom_asset_upload_policy` migrations in particular need applying. |
| Two-account access-policy verification (RLS, Storage paths, revocation, account deletion) | **Not yet exercised** against the hosted project. |
| Browser/device verification | Capture clips, composition video, creative controls, and custom-image export have not been verified on Chrome/Edge/Firefox desktop, Android Chrome, or iPhone Safari. Minimum versions set 2026-12-03 (see FEATURES.md, Supported browsers). |
| Template catalog sign-off | Done 2026-12-03. |
| PNG format/dimensions/filename | Ratified 2026-12-03 (1200 px wide, `ephemora-<template-id>.png`). |
| Local upload in first release | Ships with camera capture. |
| Edit persistence across refresh | Built 2026-12-04 (IndexedDB, 7 days, Start over and Clear saved photos). |
| Template change after capture | Built 2026-12-04: photos move to the new template; extras stay on the old one. |
| Surprise me | Built 2026-12-03 (active category). |
| Reopen saved creation for editing; online video storage | Deferred. |
| Fully custom slot layouts; more stickers/filters/layouts; pinch gestures | Later candidates. |
| Enterprise SSO | Open. |
| Google sign-in | Depends on provider being enabled in the hosted project. |

### Update 2026-12-05: business access and event guest photos

This page was written before the workspace, business and guest-photo work and is partly out of date. What changed since, in the order built (details in [the plan](PLAN-event-contributions.md), [ADR 0003](adr/0003-event-guest-contributions.md) and [ADR 0004](adr/0004-approval-gated-business-access.md)):

- **Platform settings** (admin-tunable numbers, business photo limit 2,000) and **approval-gated business access** (request screen, approval by an administrator in the Supabase dashboard; the outcome and administrator emails are not built yet).
- **Emailed sign-in codes** (built, offered only through a guest link; the hosted email settings are not applied).
- **Event guest photos:** per-event settings, a separate guest link, an upload function with limits and specific refusals, blocking, held photos, reports, host screens, and the guest page and Export card.
- **On the hosted project** (applied 2026-12-05, see [Audit](AUDIT.md#hosted-rollout-of-event-contributions-2026-12-05)): all migrations through `20261205120000`, and the `event-contribution` and `shared-gallery` functions.
- **Still open:** hosted email settings, the rehearsal event on real devices and a phone, the frontend deployment of the guest page, device checks in browsers, and moving ADR 0003 and 0004 from Proposed to Accepted.
- **Tests at this point:** 559 database assertions, 83 API tests against a local stack, 597 frontend tests; lint, type check and build pass.

### Update 2026-12-15: duet frames

A two-person frame (template `duet-frame`): one person fills a half and shares a link, a second signed-in person fills the other half. New migration `20261215120000_duet_frames.sql` (table and private bucket), new `duet-frame` Edge Function, `delete-account` clean-up, and `/duet` screens in the app. Details and open items are in [Features](FEATURES.md). Applied to the hosted project on 2026-12-21 (the table and bucket were already there by hand, so the migration was recorded with `migration repair`; `duet-frame` and `delete-account` deployed). **Not yet verified with two real accounts.** Frontend: lint, type check and the unit tests pass; the function and migration have not been run locally.

### Update 2026-12-21: duet tab and gallery copies

Duet frames have their own **Duet** tab with six two-photo frames (`duet-frame`, `duet-stack`, `duet-instant`, `duet-postcard`, `duet-noir`, `duet-golden`), all listed in the `duet-frame` function. A completed frame is copied into both people's galleries by the function; new migration `20261221120000_duet_gallery_copies.sql` records each person's copy on the frame and grants the service role insert and delete on `gallery_creations`. Also fixed broken characters ("â€¦", "Â·") on the duet screens. Frontend lint and build pass; unit tests pass except `placePhotosLocked.test.ts` ("never puts a photo in the locked slot, even when it is the active one"), which also fails without this change. The function was not run locally (no Deno or Docker here).

## 5. Recent history (latest first)

1. Docs: gallery, custom-asset, hosted-Supabase decisions
2. Header redesign (avatar, compact actions)
3. Save to gallery from Export with sign-in return; Google provider check
4. Custom backgrounds and stickers
5. Supabase CLI + hosted deployment guide
6. Full-width header/footer and mobile menu
7. Icon-based, full-width gallery feed
8. Paginated gallery data with batched, cached thumbnail URLs
9. Keyset pagination and overview RPCs
10. Private gallery schema, sharing, Edge Functions

## 6. Suggested next steps

1. Link the hosted Supabase project, apply migrations, deploy both Edge Functions.
2. Run the two-account verification checklist in `core/backend/README.md`.
3. Run `npm.cmd run lint`, `test`, and `build` in `core/frontend` and record results (this snapshot did not run them).
4. Device-test capture, clip recording, video export and filtered downloads on real devices, especially iPhone Safari.
