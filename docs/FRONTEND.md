# Frontend implementation guide

**Status: proposed.** Check the code before using any path below. The frontend implements the full local journey (see [UI shell](#ui-shell-implemented)); some directories from the structure below are still empty.

## Current setup

The app lives in `core/frontend`. `package.json` provides `dev`, `build`, `lint`, `test`, and `preview` scripts. Vite uses React and Tailwind plugins, and Vitest runs the unit tests. The UI library is shadcn/ui (see [UI library](#ui-library)). No router or global state library is installed. `motion` is installed for transitions and the capture countdown. The app uses it for step transitions (`AnimatePresence` in `App.tsx`), the progress bar fill, the template preview swap and button press feedback. `App.tsx` wraps everything in `MotionConfig reducedMotion="user"`, so keep new animations under it.

### UI shell (implemented)

The shell follows the [UI](UI.md) journey. The root path (`/`) opens a four-section landing page with a hero, how-it-works steps, template showcase, and closing CTA. The hero and top navigation offer template entry; the hero also offers a blank-layout entry. The showcase cycles through three illustrative sample compositions using keyboard-accessible controls. Choosing either entry opens `/create` and the five-step journey; `/create` restores valid category and template query parameters. No router is installed.

- `src/app/App.tsx` holds the landing state and journey step (`home`, `select`, `source`, `customize`, `review`, `export`) in React state and owns the template selection hook, so the choice survives step changes. `src/app/pages/` contains the landing page and the five journey screens. These page components compose domain UI and behavior from `features/` without owning feature logic.
- `src/app/journey.ts` defines the five steps. `src/app/layouts/` holds `AppHeader`, `StepIndicator` (earlier steps are clickable, later ones disabled), `AppFooter`, and their shared `BrandMark`.
- `src/components/ui/` holds generic reusable controls and keyboard navigation helpers. `src/features/` keeps domain components, hooks, pure logic and colocated tests grouped by auth, camera, editor, export and templates. `src/features/auth/supabaseClient.ts` owns the browser auth client. `src/styles/index.css` contains global application styles; `src/main.tsx` is the browser entry point.
- `features/templates/` holds:
  - `catalog.ts`, the 31-template first-release catalog (see [Features](FEATURES.md#first-release-template-catalog)). Each template has its photo count, columns, a layout, a derived export aspect ratio and default frame and filter IDs.
  - `layout.ts`, the layout proportions (padding, gap, caption band and font size as a percent of composition width) and `aspectFor`, which derives a template's aspect ratio from the photo shape. Previews and the export renderer both read these, so they stay in step.
  - `useTemplateSelection.ts`, the selection hook that reads and writes `/create?category=…&template=…` with `history.replaceState` and validates IDs with a fallback notice.
  - `TemplatePreview.tsx`, which draws a template with empty slots through `CompositionPreview`, so the preview shows its real geometry and default look.
  - `ChooseLook.tsx`, the landing and Choose look screen; an empty selection URL defaults to Create Your Own and Blank · 1 photo.
- All five journey screens are implemented. The placeholder page was removed.
- `features/auth/AuthProvider.tsx` owns the optional Supabase Auth session and exposes email/password, signup, Google OAuth, and sign-out operations to the login dialog and app header. `features/auth/LoginScreen.tsx` is rendered as a native modal dialog, preserving the current home or creation screen underneath it. Direct `/login` and `/signup` URLs open the corresponding modal over home. Auth does not gate the photo journey or upload photos.
- `src/app/pages/ReviewPage.tsx` shows the final `CompositionPreview` with **Continue to export** and **Edit**.
- `features/export/` implements Export. `ExportScreen.tsx` has the states `ready`, `exporting`, `downloaded` and `error`, with **Try again** on failure. `editor/renderComposition.ts` draws the PNG on a canvas from the original photos and the edits, using the same proportions as the preview (`templates/layout.ts`). It also draws stickers and text. `downloadBlob.ts` triggers the download. **Start over** releases every photo and resets the edits.
- Saved images and clips always carry the filter. `renderComposition.ts` probes whether the browser's canvas really applies `ctx.filter` (Safari accepts it without applying it) and `chooseFilterMode()` picks `native` or `pixels`. In `pixels` mode `drawCompositionFrame` filters each photo itself: `filterGl.ts` runs the recipe on the graphics card with WebGL (fast enough for every video frame; stills are uploaded once and kept, because uploading an `<img>` costs about 10 ms every time), and `filterPixels.ts` runs the same recipe on the pixels in JavaScript when WebGL is missing or fails. Recipes in `presets.ts` may only use the functions in `SUPPORTED_FILTER_FUNCTIONS`, which a test enforces; add a function to both engines before using it.
- Application UI tokens (colours, fonts, radius, shadows, focus ring, reduced motion) are in `src/styles/index.css`, and the screens use them through the shadcn/ui components described in [UI library](#ui-library). Brand rules are in [UI](UI.md#brand-system).
- The five journey screens share `app/layouts/JourneyLayout.tsx`: `JourneyIntro` (step eyebrow, h1 with the id the step-change focus code looks for, description, optional `aside` action), `JourneyActionBar` (sticky Back + forward action) and `ContinueButton`. Photo and template surfaces use the `.journey-stage` class, and control groups use `Card` or `.journey-card`.
- `features/camera/` implements Capture or upload:
  - `usePhotoSession.ts` keeps image slots per template ID as object URLs, with an active slot. Switching template neither loses photos nor mismatches slot counts. Slots are not persisted, so a refresh clears them.
  - `useCamera.ts` has the states `idle`, `requesting`, `ready`, `denied`, `unavailable` and `error`. It requests the camera only when the person presses **Turn on camera**, ignores a permission result that arrives after leaving the screen, and stops tracks on unmount or **Turn off camera**.
  - `CameraPanel.tsx` runs a 3-second countdown and captures the mirrored frame to the active slot. `captureFrame.ts` draws the frame to a canvas and returns a JPEG object URL.
  - `UploadPanel.tsx` and `readImageFile.ts` accept JPEG, PNG or WebP up to 15 MB, check that the image decodes, and fill the active slot and then the empty ones. Files never leave the browser.
  - `SlotStrip.tsx` shows the template geometry with photos. Selecting a slot targets it for retake or replace, and each filled slot has a remove button. `CaptureScreen.tsx` composes these, and **Continue** stays disabled until every slot is filled.

  - Capture clips are implemented: a camera photo may gain a silent three-second clip from its countdown; uploads and recording failures leave still-only slots. `recordClip.ts` records the camera stream and checks that the resulting clip opens for playback. `usePhotoSession.ts` holds clip URLs beside photo URLs and releases both on replacement or removal. Capture shows available slot clips moving together; Review shows the styled composition with moving capture slots and still-only slots. `drawCompositionFrame.ts` gives PNG and video export the same geometry and edit rendering. `renderCompositionVideo.ts` records one three-second composition clip locally, 720 px wide and about 30 fps. PNG and video downloads have independent failure states. See [Features](FEATURES.md) and [UI](UI.md) for behavior and device verification still open.
- `features/editor/` implements Customize:
  - `presets.ts` holds the photo style presets (10 frame/background colors, 17 filters), kept apart from the app UI tokens. Filters are CSS filter strings: the preview uses them as CSS, and export uses canvas `ctx.filter` where it works or our own implementation of the same recipe where it does not (see above).
  - `useEditSettings.ts` holds the edits as data (`frameId`, `filterId`, `caption`, `overlays`) for the whole session. A null frame or filter means "use the template's default", so each template shows its own look until the person picks something. Edits apply to the original photos at render time.
  - `overlays.ts` defines stickers and text. An item stores its center position as a fraction of the composition, its size as a percent of composition width, its rotation and its color, so the preview and the export arrange it the same way at any pixel size. The eighteen stickers are original SVG path data in a 24 × 24 box. When a sticker is built from several overlapping subpaths they must wind the same way, or the nonzero fill cuts the overlap out (the music note and the bow had this bug); use `evenodd: true` only when a hole is wanted (camera, diamond, smile). SVG draws them in the preview and canvas `Path2D` draws them in the export. Limits: 20 items, 24 characters of text.
  - `OverlayLayer.tsx` renders items above the composition. When the Customize screen passes controls, an item can be selected, dragged with the pointer (touch included), nudged with the arrow keys (Shift for larger steps) and removed with Delete. Which item is selected is temporary UI state in `CustomizeScreen`, not part of the edit data. `OverlayPanel.tsx` adds stickers and text and edits the selected item's size, rotation, color and text.
  - `CompositionPreview.tsx` renders template geometry, photos, frame, filter and caption at the export aspect ratio, sized with container units so it scales without changing the ratio. A caption band is always reserved. It shows an alert if a photo fails to load. Review and Export should reuse it.
  - `CustomizeScreen.tsx` pairs the preview with three `Card` groups (Look, Caption, Stickers and text) built from `components/ui/ChoiceGroup.tsx` (native radio inputs whose invisible input covers the whole chip), `Input` and `Button`, plus **Reset edits**. Below `md` the preview is sticky under the header and the controls are three `SegmentedTabs`; from `md` up it is a two-column layout with every group visible (see [UI](UI.md#responsive-layout)). The open tab and the selected item are local state in this screen, not edit data. The preview height comes from the `--preview-h` CSS variable set on the layout container, which the panels also use for `scroll-margin-top` so focus scrolling clears the pinned preview.
- Create Your Own is five fixed blank templates (1, 2, 3, 4 and 6 photos). Surprise me is not built.
- `App.tsx` focuses the incoming heading and scrolls to the top when the new screen mounts after its predecessor exits.
- `components/ui/tabNavigation.ts` provides Left/Right and Home/End navigation for category, source and mobile editor tabs; each list uses a single active tab stop.
- Previews use an aspect-derived preferred width capped by the available container width. Capture and Customize use bounded grid columns so wide templates cannot push controls offscreen. Choose look shows the selected template on a stage beside a thumbnail grid of the whole category (a swipeable row on phones). `TemplatePreview` takes an optional CSS `height` so the stage can shrink on short screens.
- `camera/uploadBatch.ts` serializes image decoding, rejects overlapping batches and releases pending URLs on cancellation. `UploadPanel` disables file selection while reading and uses the latest placement callback when decoding finishes, preserving slot changes made during the read.
- Layout gotchas found in browser testing: `main` uses `overflow-x-clip` because `overflow-x-hidden` makes it a scroll container and stops the sticky bottom bars from sticking. Empty photo slots are tinted from the frame's ink color (`placeholderBackground` in `presets.ts`) because a fixed dark tint is invisible on dark frames such as Film noir.
- Known limit: the text position in the export can differ from the preview by a pixel or two, because the browser and the canvas place text lines slightly differently.

## Suggested structure as features arrive

### Planned implementation: fonts, timer, and back camera

1. Add a small font catalog with stable IDs, local font files, and explicit canvas font names. Add a caption font ID to edit settings and a font ID to each text overlay, preserving the current look as the default. Expose both choices in Customize. Wait for the selected font to load before PNG or video rendering; use the same catalog for CSS preview and canvas so text width and truncation remain consistent. Verify the bundled files' licenses before adding them.
2. Give each template a timer setting of 0, 3, or 5 seconds, initialized from the session's last timer choice. Record the timer each camera clip was captured with, per slot (`clipSeconds` in `usePhotoSession`), so the setting can change at any time and applies to the next capture; `compositionSeconds` gives the video the length of the longest clip. In `CameraPanel`, derive countdown and optional recording from that setting. A 0-second shot skips recording. Remove the fixed `CLIP_SECONDS` assumption from capture and composition export; the export duration follows the selected template timer when clips exist. Preserve the still photo if clip recording fails.
3. Make camera direction an explicit Front / Back selection in `useCamera` and `CameraPanel`. Stop old tracks before requesting a new camera, guard late permission responses, and recover if the requested back camera is unavailable. Carry the actual direction used with each captured slot. Apply mirroring to front captures only in the live view, still capture, clip preview, and composition renderer; do not alter existing slots when switching direction. Keep camera data and media local to the browser.
4. Verify pure clip-duration and slot-orientation rules with focused Vitest tests. Run lint, build, and tests, then manually check 0 / 3 / 5 second capture, retakes, template switching, front/back switching, mixed-camera compositions, font selection, PNG/video parity, and unavailable-camera recovery on the target browsers and devices. The existing Edge fake-camera pass cannot establish physical back-camera behavior or Safari recording support.

```text
core/frontend/src/
  app/             application composition and navigation
  components/      reusable, product-neutral UI pieces
  features/
    camera/        stream lifecycle and capture UI
    templates/     category catalog, template definitions and selection UI
    editor/        edits and composition preview
    gallery/       later, if approved
    sharing/       later, if approved
  lib/             browser and rendering helpers shared across features
  pages/           route or journey-level screens if useful
```

Create files when the feature needs them. Keep code for a feature together, including its tests. Use `components/` for pieces reused across features; avoid moving every component there by default.

## State and flow

**Gallery and custom asset client:** `/gallery` is outside the five-step creation journey. Signed-in users can save, list, download, organize, delete, and share creations or folders; QR links open a view-only `/share/<token>` page. Export renders the PNG and a browser-local thumbnail only after Save to gallery. Customize lets signed-in users upload PNG or WebP background and sticker assets, then apply them to the preview and export. Account deletion is available from the gallery. The Supabase migrations and Edge Functions in `core/backend/supabase/` must be deployed before these cloud actions work. The local editing journey still requires no account.

Start with local React state for isolated controls. A session-wide model should hold the selected template ID, ordered image slots, and edit settings. The template catalog defines stable IDs, category, slot count, geometry, and defaults. Keep user edits separate from those defaults; changing a frame color or filter does not change the template's photo count. Add a state library only if cross-screen state becomes hard to maintain with the simpler model. Keep temporary UI state, such as an open panel, separate from image data and export settings.

Prefer explicit journey states (`select`, `source`, `customize`, `review`, `export`) and explicit capture states (`requesting`, `ready`, `counting`, `capturing`, `error`) over several unrelated booleans. Preserve enough information to retry camera acquisition or one photo slot after failure.

The proposed selection URL is `/create?category=frames&template=minimal-white`. Parse and validate IDs against the catalog, reflect a changed selection in the URL, and restore a valid selection on refresh. Query parameters hold public selection data only. Adding a router is an implementation choice; this URL alone does not require one.

## Camera and image work

- Acquire camera access in response to the capture journey, handle denial and missing devices, and stop old tracks when leaving or switching cameras.
- If local upload is included, validate file type and size and decode it into the same slot model used for camera captures.
- Store photos in a form suitable for preview and rendering while watching memory use on phones.
- PNG export sizes live in `features/export/exportOptions.ts` (pure: dimensions, print-sheet placement, filenames, a pixel cap). `renderComposition(template, slots, edits, options)` draws the composition translated onto the sheet; `drawCompositionFrame` takes `{ transparent }`. The video renderer does not use these options.
- The session survives a refresh through `features/session` (see [Architecture](ARCHITECTURE.md)): `usePhotoSession` exposes its whole state (`state`) and can load one back (`hydrate`); `useSessionPersistence` saves it after changes and restores it once at startup. Add new session data to `PhotoState` and `sessionSnapshot.ts`, or it will not survive a refresh.
- Photos are stored per template ID. On Continue from Choose look, `carryOver` in `usePhotoSession` moves the photos (with clips, cameras and clip lengths) from the template that last held photos to the new, empty one, using the pure `carryPhotos`; whatever does not fit stays on the old template and a notice explains. Moving instead of copying keeps one owner per object URL, so replacing a photo can never revoke a URL another template still shows.
- Define template geometry independently from screen pixels so a responsive preview and exported image use the same arrangement.
- Keep editing choices as data. Render from the original captures plus choices so edits can be changed or undone without degrading the source images.
- Test export dimensions and orientation with representative portrait and landscape inputs once those requirements are fixed.

## UI library

**Current (2026-12-03): shadcn/ui on Tailwind 4, used on every screen.** See [ADR 0002](adr/0002-ui-library-shadcn.md) for why it was chosen over Mantine and React Bits.

| Need | Use | File |
| --- | --- | --- |
| Any button | `Button` (`variant`: `default` = rosewood forward action, `secondary`, `outline`, `ghost`, `ink`, `destructive`, `destructive-outline`, `link`; `size`: `sm`, `default`, `lg`, `icon`, `icon-sm`; `asChild` for a link) | `components/ui/button.tsx` |
| Text field, multi-line field, select | `Input`, `Textarea`, `NativeSelect` | `components/ui/input.tsx` |
| Field label | `Label` | `components/ui/label.tsx` |
| Grouped controls | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` | `components/ui/card.tsx` |
| Status pill | `Badge` (`default`, `secondary`, `outline`, `success`) | `components/ui/badge.tsx` |
| Tabs | `SegmentedTabs` (ARIA tabs, one tab stop, arrow keys and Home/End) | `components/ui/segmented-tabs.tsx` |
| Single choice from chips | `ChoiceGroup` (native radios) | `components/ui/ChoiceGroup.tsx` |
| Modal | Native `<dialog>` through `Modal`, `PromptDialog`, `ConfirmDialog` | `features/gallery/Dialogs.tsx` |
| Icons | Lucide icons from `react-icons/lu`, always with `aria-hidden="true"` next to visible text | — |
| Class merging | `cn()` | `lib/utils.ts` |
| Colour theme | `useTheme()` (System / Light / Dark, saved in localStorage as `ephemora-theme`) and `ThemeToggle` in the header | `app/theme.ts`, `app/layouts/ThemeToggle.tsx` |

Rules:

- Import with the `@/` alias (configured in `vite.config.ts`, `tsconfig.json` and `tsconfig.app.json`). Add new shadcn components with `npx shadcn@latest add <name>` from `core/frontend`. `components.json` points the CLI at `src/styles/index.css` and `@/components/ui`. Review generated code against the tokens before committing.
- Do not add new bespoke button, input or tab CSS classes, hex colours in class names, or `text-red-*`. Use the components and the semantic tokens (`text-muted-foreground`, `bg-card`, `border-border`, `text-destructive`, …). In this app `accent` means shadcn's hover wash, and the brand action colour is `primary`.
- One `default` (rosewood) button per screen, for the action that moves the person forward. Everything else is `secondary`, `ghost` or `link`.
- Headings get their serif face from `@layer base`, so a utility such as `font-sans` can still override it.
- Feature-specific CSS that remains in `index.css` (landing art, gallery grid and viewer, mobile menu, `.journey-stage`) must use the CSS variables.
- Dark mode: every colour must come from a token so it switches with the `.dark` class. Use `shadow-xs` / `shadow-card` / `shadow-lift` (not hex shadows), tint notices with `bg-destructive/10` or `bg-sage/10` (not `red-*` or `green-*`), and use `--paper` only for things that represent a physical print. When a component truly needs a different rule in dark mode, use Tailwind's `dark:` variant. The theme logic lives in `app/theme.ts`; the inline script in `index.html` repeats its rule for the first paint, so change both together.

## Styling

Tailwind 4 with the shadcn/ui token layer is the styling system (see [UI library](#ui-library)). Keep photo style presets and their colours/effects separate from application UI tokens so a new composition aesthetic does not require a new app theme. The composition preview must maintain the export aspect ratio at every viewport size.

## Environment

Use Vite client environment variables only for values safe to expose in a built browser bundle. `core/frontend/.env.example` lists the Supabase URL and publishable key names. Keep the hosted project values in the ignored `core/frontend/.env.local`; never put a service-role key in a Vite variable. Run the frontend with `npm.cmd run dev` from `core/frontend`; it connects directly to hosted Supabase without a local backend process. The photo journey still works without cloud credentials.

## Open choices

- Whether the small step state machine and URL handling in `journey.ts` (no router library) should be replaced by a router if routes multiply. It is enough for `/`, `/create`, `/gallery` and `/share/<token>` today.
- Preview rendering strategy and its performance on lower-powered phones.
- Browser automation tools for the camera, drag, export and responsive checks. The unit test runner is settled (Vitest).
