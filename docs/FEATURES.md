# Feature scope

**Status: proposed.** The [project README](../README.md) describes the broader vision. This document suggests a smaller first release so the basic journey can be built and evaluated before adding cloud features.

## Product goal

A person can choose a starting template, make a personalized photo in a browser, and download it without an account. The experience should be simple across desktop and mobile while allowing different creative styles instead of steering every result toward one aesthetic.

## Status at a glance

_As of 2026-12-03, from the code and the verification notes in [Coding](CODING.md). "Built" means it works in the app and passes the automated tests; it does not mean it has been checked on real devices. Details of each behavior are in the sections below._

| Area | Feature | Status | Still open |
| --- | --- | --- | --- |
| Choose look | Categories and the 31-template catalog (18 signed off 2026-12-03, 13 added 2026-12-04), plus the Duet tab (6 duet templates, 2026-12-21) | Built | None |
| Choose look | Surprise me (random template from the active category) | Built | None |
| Capture | Camera, countdown timer (0 / 3 / 5 s, changeable any time), Front / Back, camera picker | Built | Browser and device verification, minimum versions |
| Capture | Take all remaining photos with one press (1 s pause between shots, Stop) | Built | Not tried with a physical camera |
| Capture | Reorder photos by dragging one onto another slot (mouse and touch; Alt + arrow keys on the keyboard), and Retake all | Built | Dropping onto a slot swaps the two photos. The Earlier / Later buttons were removed. Not yet checked on a real touch device |
| Capture | Silent capture clips per photo | Built | Browser and device verification |
| Capture | Local upload (JPEG, PNG, WebP up to 15 MB) | Built, ships with camera capture | None |
| Customize | Frame, filters, photo crop/zoom/align, caption, 65 fonts, stickers and movable text (up to 20) | Built | Physical-device and touch verification |
| Customize | Undo and redo (buttons, Ctrl/Cmd+Z), including Reset edits | Built | None |
| Customize | Uploaded PNG / WebP backgrounds and stickers | Built | Custom-image export not verified on devices |
| Review | Final composition, clip playback with Pause / Play | Built | Device verification |
| Export | PNG download (1200 px wide) | Built, ratified 2026-12-03 | None |
| Export | Size options (Large 2×, Print 4×6 and 2×6 in at 300 dpi) and Transparent background | Built 2026-12-04 | GIF export deferred by the product owner |
| Export | Composition video (720 px, MP4 or WebM) | Built | Browser and device verification |
| Export | Filtered image and clip saved with the filter in every browser (native canvas filter, else WebGL, else JavaScript) | Built 2026-12-05 | Checked in Chrome with its canvas filter switched off; needs a real iPhone and Mac check |
| Export | Share and Copy image | Built | Not tried on a real phone or in Safari |
| Account | Terms of Service and Privacy Policy pages, linked from the footer, with a required agreement at sign-up | Draft text built 2026-12-04 | Owner fills placeholders and has it reviewed; see [Legal review](legal-review.md) |
| Account | Sign-in, My gallery, folders, QR sharing, account deletion | Code complete locally | Hosted deployment and live two-account verification |
| Business | Workspaces, events, branding, custom domains | Code present; database and functions applied on the hosted project (2026-12-05) | Live verification on real devices; see [ADR 0001](adr/0001-workspace-tenancy.md). Approval-gated business access ([ADR 0004](adr/0004-approval-gated-business-access.md), proposed) is built; its emails are not. Signed-in guest photos for an event gallery ([ADR 0003](adr/0003-event-guest-contributions.md), proposed) are built end to end and deployed to the hosted database and functions, but not yet rehearsed on real devices; the frontend and the hosted email settings are not yet deployed |
| Capture | Template change after capture (photos move to the new template) | Built | None |
| Core journey | Session persistence: photos and edits survive a refresh (IndexedDB, 7 days) | Built | Checked in Chrome only; Safari and Firefox storage limits untested |
| Product | Edits surviving a refresh | Not built | Whether local persistence is needed |

## Template Selection System

**Proposed.** The first creation screen combines category browsing and template selection. The four proposed categories are **Photostrips**, **Single Photo**, **Frames**, and **Create Your Own**. Categories are a way to browse; each template supplies the concrete photo count and geometry. A frame template may therefore contain a strip or a single photo.

| Category | Initial direction |
| --- | --- |
| Photostrips | 2-cut, 3-cut, and 4-cut formats. |
| Single Photo | Portrait and instant-film starting points. |
| Frames | Pre-designed compositions with visible frame previews. |
| Create Your Own | A blank starting point; photo count and geometry must still be defined before capture. |

A template defines its stable ID, category, photo count, image-slot geometry, and default appearance. Selecting it starts a session. The editor may override supported colors, filters, frames, stickers, and text without silently changing the required photo count or slot geometry. Changing template after photos exist brings the photos along (see below), so a person can try another look without retaking them.

**Template change after capture:** when the person continues with a template that has no photos yet, the photos from the template they were using move across in order, filling the new template from its first slot, together with each photo's capture clip and camera. If the new template has more slots, the rest stay empty and the first empty slot is selected. If it has fewer, the photos that do not fit stay on the old template, nothing is deleted, and a notice on Capture says how many came along and where the rest are ("Postcard holds 1 photo, so 1 came along and 3 stayed on 4-cut strip. Switch back to 4-cut strip to use them."). If the new template already has photos of its own, nothing moves. Photos are moved, never copied, so each has one owner.

The selection screen should show category navigation, large previews with previous/next controls, the required photo count, a clear selected state, and a primary **Continue with this** action. **Surprise me** shows a different random template from the active category; the person still presses Continue. The selected category and template may be represented by public URL parameters; photos must not be placed in the URL.

**Orientation and frame style (built 2026-12-21, draft):** Choose look also offers an **Orientation** choice (Vertical / Horizontal) and a **Frame style** picker, both applied to every template and kept with the edits, so Capture, Customize, Review, the PNG, the video, a saved session and a duet all use them. Customize's Reset edits leaves them alone.

- *Orientation* turns the grid on its side and keeps each photo's shape and every margin: a vertical 3-cut strip becomes three photos in a row, a 2 × 3 grid becomes 3 × 2. Where rows and columns are equal (one photo, 2 × 2) the photo cells turn instead, so a portrait becomes a landscape. Square single photos and square grids of squares cannot turn, and the choice is hidden for them.
- *Frame style* is the decoration around the photos, drawn in the frame colour's ink and independent of that colour. Bare (the earlier look) is the default. Ephemora puts the wordmark and a QR code above slim, even margins; the QR code opens the site (`VITE_SITE_URL`, or the address the app is served from) and sits on a light tile on dark frames so scanners can read it. Gallery mat (wide, bottom-weighted mat with a hairline round each photo), Stationery (double rule), Film (sprocket holes and edge print), Soft (rounded photos), Keepsake (the date between fine rules) and Deco (stepped Art Deco corners) were chosen from common elegant photobooth and print-framing looks. The preview draws each style's marks with the same canvas code as the export.

**Open:** whether orientation and frame style should also appear in the selection URL, so a shared link carries them.

### First-release template catalog

Signed off by the product owner on 2026-12-03 as 18 templates, then extended by the product owner on 2026-12-04 with 13 more layouts drawn from common photobooth formats, for 31 in total. The 13 additions were reviewed with the original 18 and the set stays final for v1. Template IDs are stable because they appear in the selection URL. A template sets its photo count, layout and default frame and filter. The person's own edits override the defaults and never change the photo count or slot geometry.

| Category | Templates (photos) |
| --- | --- |
| Photostrips | 2-cut strip (2), 3-cut strip (3), 4-cut strip (4), all vertical with landscape-leaning photos; **added:** Jumbo strip (5, the long 2×8 format), Wide 3-cut (3 across) and Wide 4-cut (4 across) for 6×4 prints |
| Single Photo | Portrait (1, 3:4), Square (1, 1:1), Instant film (1, square with a deep caption band, cream frame, vintage filter), Postcard (1, 3:2); **added:** Landscape (1, 4:3), Widescreen (1, 16:9), Story (1, 9:16) |
| Frames | Minimal white (3), Film noir (3, black frame, mono), Pastel duo (2, pink, pastel), Retro grid (4, 2 × 2, cream, vintage), Sky quad (4, 2 × 2, sky), Sage pair (2, side by side, sage, warm); **added:** Instant duo (2, stacked, deep caption, cream, faded), Postcard duo (2, stacked 3:2, white; fills a 4×6 print well), Side by side (2, 4:3, butter, golden hour), Memory strip (3, deep caption, terracotta, matte), Contact sheet (6, 3 × 2, midnight, silver), Nine-up (9, 3 × 3, lilac, bright) |
| Duet (added 2026-12-21) | Two people, one photo each (see Duet frame below): Duet frame (side by side, pink, warm), Stacked duet (cream), Instant duet (square, deep caption, white, faded), Postcard duet (stacked 3:2, sky, bright), Noir duet (side by side, black, mono), Golden hour duet (side by side 4:3, butter, golden hour) |
| Create Your Own | Blank with 1, 2, 3, 4 or 6 photos and the default white frame |

Photo shapes are fixed per template; no template resizes its photos to fit the capture.

## First release: one complete local journey

| Step | Expected behavior | Acceptance criteria to refine during implementation |
| --- | --- | --- |
| Choose look | Browse a category and select one template on the same screen. | The preview shows the required photo count; selection can change before capture; no sign-in or camera permission is required for browsing. |
| Capture or upload | Fill the template's image slots from a live camera or local files, if both entry methods are included in the release. | Camera errors have recovery paths; uploaded files are validated; each slot can be filled or replaced. |
| Customize | Pick a frame/background and apply a small set of visual treatments from different styles. | Edits appear in the preview and can be changed without recapturing; style choices are not tied to one theme. |
| Review | Show the complete composition at its export aspect ratio. | The person can return to customization and see the exact result intended for export; when motion exists, the composition clip matches the selected template and edits. |
| Export | Render an image locally and, when at least one slot has motion, one composition clip. | The downloaded PNG has the selected template and edits; the video matches it and plays all available slot clips together. A failure in either output has its own retry path. |

The table describes proposed behavior, not a promise that every control or visual treatment must ship at once. A vertical slice may start with one template, camera capture, and download, then broaden after the full path works. Local upload ships with camera capture in the current build.

**Shell behavior:** Capture or upload offers both camera and local upload. The camera starts only on request, the countdown (0, 3 or 5 seconds) runs once per photo, and the captured image is mirrored to match the preview. Upload accepts JPEG, PNG and WebP up to 15 MB, and adds a photo of 24 megapixels or more with a note that it may slow a phone down (the decoded size, not the file size, is what costs memory). The PNG format and the browser and device verification are marked in the status table and remain **Open** below. Customize offers ten frame/background colors, seventeen filters, a caption of up to 30 characters, eighteen stickers and movable text, plus an Add date button that places today's date ("03 DEC 2026", amber, lower right) as an ordinary text item. Stickers and text can be dragged, nudged with the keyboard, resized, rotated, recolored and removed, up to 20 items. The panel shows how many are left ("17 of 20 left") and, at the limit, asks the person to remove one to add another. Undo and Redo buttons sit beside Reset edits and also answer to Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Ctrl+Y) unless a text field has focus, where the browser's own text undo applies. Changes of the same kind made in quick succession, such as typing a caption or dragging a sticker, undo as one step; up to 100 steps are kept, Reset edits can itself be undone, and the history is cleared when a draft is restored after sign-in. Review shows the final composition with a shortcut back to editing. Export renders a PNG locally, 1200 px wide with the template's height, named `ephemora-<template-id>.png`; this format, size and filename were ratified on 2026-12-03. No step sends photos anywhere.

**Capture clips:** Each camera capture keeps the still photo and pairs it with a silent three-second capture clip recorded during the existing countdown, ending when the photo is taken. The clip belongs to that photo slot. Local uploads remain still-only. If recording is unsupported or fails, a successful still photo still fills its slot; the app explains that the clip is unavailable and offers a retake. One composition clip represents the whole finished template, including all of its image slots, and is offered for download alongside the existing PNG when at least one slot has a capture clip. Its slots play simultaneously for roughly three seconds; uploaded and photo-only slots remain still. The composition clip uses the same frame, filter, caption, and stickers as the PNG.

**Further clip behavior:** Each camera capture clip is mirrored in playback and composition export to match its still photo. Replacing or removing a slot's photo also removes its capture clip. Available clips autoplay and loop by default, with one visible Pause/Play control for the motion shown on each screen. When reduced motion is requested, show stills until the person presses Play. Clips are kept with their photos in the saved session (see Session persistence below) and are deleted with it. If composition video export fails, keep the PNG download available and offer a separate video retry. Export also offers Share (the device's share sheet, with the PNG attached) where the browser supports sharing files, and Copy image (to the clipboard) where it supports image clipboard writes; each button appears only when it can work, and neither sends the image anywhere except to the app or place the person chooses. The PNG is rendered once when Export opens so these buttons can respond straight from the tap. Target current Chrome, Edge, and Firefox on desktop, Chrome on Android, and Safari on iPhone, with photo-only fallback when recording is unavailable. The video uses a browser-supported MP4 or WebM format with the matching filename extension, and is 720 px wide at the template aspect ratio at about 30 fps. Device verification remains **Open**.

If playback errors, stalls, or drops many frames, the preview shows stills and leaves Play available to try again. The captured clips and video export remain available; this fallback affects preview playback only.

**Creative controls:** Offer independent caption and movable-text fonts from a searchable picker grouped as Serif, Sans serif, Display, Script and Typewriter: the original serif and the bundled Cormorant Garamond, Inter and Caveat (with their SIL Open Font License texts in the frontend public assets), plus 61 curated Google Fonts families (since 2026-12-21). Google families load from fonts.googleapis.com only when the picker opens (one small request that holds just the letters of the names) or a family is chosen; exports wait for them. **Photo framing** (since 2026-12-21): in Customize's Photos tab, or by dragging a photo on the preview, each photo can be zoomed (100–400 %), repositioned within its cell, aligned to an edge or the centre, and reset; pinch, Ctrl + scroll and the arrow and + / − keys work too. The photo itself is never changed, only which part of it the cell shows, and the PNG and video use the same crop. The timer choice of 0, 3, or 5 seconds appears on Capture or upload, defaults to 3, and can be changed at any time; a change applies to the next camera photo. Each clip keeps the length it was recorded with, and the composition video lasts as long as the longest clip (a shorter one holds its last frame). Other templates inherit the last selected timer. Zero-second captures save a still without a clip; timed captures record during the selected countdown. Front and Back choices persist for the current session and can switch between shots. When the device has more than one camera, a Camera picker lists them by name (a webcam, a phone's extra lenses); picking one starts that camera, and cameras plugged in or removed later update the list. Each slot retains its orientation through preview and composition video rendering. If Back is unavailable, the camera panel offers Front or upload. Browser and device verification remains **Open**.

**Arranging photos:** once a photo exists, Capture shows Earlier and Later buttons that move the selected photo one slot, in reading order, taking its capture clip, camera direction and clip length with it; the moved photo stays selected so the same button keeps moving it, and a button is disabled at the end of the strip. Retake all empties the current template's slots after a confirmation that says how many photos go and that it cannot be undone; other templates' photos are untouched. Dragging photos is not built.

**Export options (decided 2026-12-04):** the default stays the ratified 1200 px wide PNG named `ephemora-<template-id>.png`. Export also offers an Image size and a Transparent background switch, which apply to Download, Share and Copy image:

| Size | Pixels | Filename suffix |
| --- | --- | --- |
| Standard | 1200 px wide, height from the template | none |
| Large (2×) | 2400 px wide, reduced when a very tall template would exceed 16 million pixels (the canvas limit on iPhone Safari), with a note on screen | `-2x` |
| Print 4×6 in | 1200 × 1800 px, 300 dpi | `-4x6` |
| Print 2×6 in | 600 × 1800 px, 300 dpi | `-2x6` |

Print sizes fit the whole composition inside the sheet, centred, without cropping or stretching; the margin takes the frame colour. Transparent background leaves out the frame colour (and the margin on print sizes) and any custom background; photos, caption and stickers stay, and the caption keeps the frame's ink colour, so check it against where the image will be used. A transparent image adds `-transparent` to the filename. Save to gallery always stores the standard size with the frame colour. The video export is unchanged, and animated GIF export is deferred.

**Looks, stickers and layouts (added 2026-12-04):** the product owner asked for at least ten more of each, researched online. The research found the common formats (2×6 strips of three or four frames, a 2×8 jumbo strip, 4×6 and 6×4 grids), the CSS-filter techniques behind popular looks, and the usual photobooth props (crowns, speech bubbles, hearts, stars, rainbows). Everything is original work, not copied artwork.

- **Filters (12 new, 17 in all):** Noir, Faded, Matte, Cool, Golden hour, Sunset, Rosé, Mint, Dusk, Punch, Bright and Silver, built only from filter functions that look identical at preview and export size (no blur). Cool, Mint and Dusk tint by wrapping a sepia between two opposite hue rotations, so skin tones keep their hue; a plain rotation would turn them blue. The preview and the downloaded PNG use the same recipe, and so does Save to gallery.
- **Stickers (12 new, 18 in all):** Crown, Moon, Sun, Cloud, Speech bubble, Bow, Balloon, Rainbow, Music note, Camera, Paw print and Diamond, each a single-colour shape the person can recolour.
- **Frame colours (4 new, 10 in all):** Lilac, Butter, Terracotta and Midnight, each with a caption colour that meets 4.5:1 contrast.
- **Layouts (13 new):** listed in the catalog table above.

The new looks are saved with their filter in every browser too, by the same method (see Supported browsers).

**Terms and Privacy (draft, 2026-12-04):** `/terms` and `/privacy` show a Terms of Service and a Privacy Policy, linked from the footer and from the sign-up dialog. Creating an account with an email address requires ticking an agreement to both, and the versions agreed to and the time are recorded in the new account's profile; Google sign-in shows the same agreement as a note but cannot yet record it. The text covers what the owner asked for: photos stay in the browser unless saved or shared, the copy kept in the browser, gallery retention, the 25-creation limit, sharing, account deletion and who handles the data. It is a draft that has not been reviewed by a lawyer; the pages say so and list what is still to be filled in. See [Legal review](legal-review.md).

## Later candidates

- Pinch-to-resize and rotate gestures, and further stickers, filters and layouts beyond the 2026-12-04 additions.
- Additional templates in each category, after v1.
- A private gallery history with owner-managed folders and an All creations view. The first online save stores a finished PNG and thumbnail; reopening for editing and online video storage are deferred. Optional Supabase Auth supports email/password and Google login.
- Uploaded PNG/WebP background images and stickers for use in Customize, separate from saved creations in the gallery. Fully custom slot layouts remain a later candidate.
- View-only QR sharing for an individual saved image or a selected gallery folder without requiring the recipient to sign in. A link stays active until its owner revokes it. Deleting a saved image removes its stored files and disables its share link.

**Duet frame (built 2026-12-15, draft, not yet exercised against a hosted project):** templates for two signed-in people, one half each. Since 2026-12-21 they have their own **Duet** tab in Choose look, with six frames to pick from; each has two photo slots. The first person fills the first slot (the second is locked and kept for their partner), then on Export presses **Create invitation link**, which sends their half to Ephemora and returns a `/duet/<token>` link with a QR code, Copy link and the device share sheet. The second person opens the link while signed in, sees the first half in the frame, presses **Add my photo**, takes the other half in the normal journey (the first half is locked) and presses **Complete the frame**. Both people then see the finished frame at the same link and can download it. Since 2026-12-21 the finished frame is also put in **both people's galleries** when it is completed: the function makes a copy in each person's personal gallery (it counts towards their 25), using a preview the completing browser draws. If a person's gallery is full, or they later delete the copy, the frame's page offers **Save to gallery** to make it again; each person has at most one copy per frame. The copies belong to their gallery owners: removing the duet frame, or the other person deleting their account, leaves each person's copy in place. Decisions: both people must be signed in (the function refuses every signed-out call; choosing the template while signed out opens sign-in); only the two people involved can see the images, except that while a frame is open the signed-in holder of the link can see the first half; the first person to complete it claims it, and a person cannot complete their own frame; only the frame, filter, caption, caption font, orientation and frame style are shared, never stickers, photo framing or custom images (the `duet-frame` function accepts the last two since 2026-12-21; it needs redeploying for them to reach a partner); a person may have 5 frames waiting and 50 in all; either person can remove a finished frame (removing it for both), and the owner can cancel an open one; deleting an account removes the frames the person was part of. The halves and the finished frame are stored in the private `duet-private` bucket through the `duet-frame` Edge Function, so they leave the browser only when the person presses the send or complete button. **Open:** expiry for frames nobody completes; telling the first person by email when the frame is completed; a two-account check of the access rules (hosted rollout done 2026-12-21).

Gallery and sharing depend on product and privacy decisions in [Architecture](ARCHITECTURE.md). Local file upload can be added independently because it need not send photographs to a server.

## Cross-cutting behavior

- Uploads accept one batch at a time and decode sequentially. The selected slot at completion receives the first photo, using the latest slot state. Leaving the upload panel cancels the pending batch and releases its decoded photos. No files are sent to a server.
- **Session persistence:** the in-progress session is kept on the device, in the browser's own storage and never on a server, so a refresh or a closed tab does not lose it. It is saved shortly after each change, restored on the next visit with a "Welcome back" notice (Continue, Start over, Dismiss), and deleted after 7 days, by Start over, or by Clear saved photos in the footer. A session with no photos is not kept. If the browser's storage is full or blocked, a notice says the photos will not survive a refresh. Only the latest session is kept, so two tabs overwrite each other. The footer, the Capture screen and the README say plainly that a copy is kept.
- Camera permission denial, unavailable hardware, capture failure, and export failure need distinct user-facing states.
- Controls should work with keyboard and touch; countdown status and errors need text equivalents.
- Captured images and generated strips should not leave the device without an explicit user action.

## Customer segments (approved direction)

Ephemora serves consumers (create, save to a personal gallery, share) and photobooth businesses (events, operators, client galleries, branded galleries) on one platform and one gallery engine. Creation stays local-first for both. Ownership, roles, sharing scope and the phased rollout are in [ADR 0001](adr/0001-workspace-tenancy.md). Workspaces, events, branding and custom domains are present in the code (see the status table); hosted deployment and live verification are pending. Billing and kiosk mode are not built and stay **Open** until their phase is designed.

## Open decisions

| Decision | Why it matters |
| --- | --- |
| Verification on real devices | Minimum versions are set (see [Supported browsers](#supported-browsers)), but capture clips, composition video, creative controls, custom-image export, Share and Copy image have not been checked on physical devices or in Safari and Firefox. |

## Supported browsers

**Decided 2026-12-03:** the minimum is what the technology stack itself requires, the same floor most current web products use, so nothing in the app is held to an older browser than its tools support. The app is built with Tailwind CSS 4, whose [documented floor](https://tailwindcss.com/docs/compatibility) is Chrome 111, Safari 16.4 and Firefox 128; the build tool compiles for Chrome and Edge 111, Safari and iOS 16.4.

| Browser | Minimum version | Notes |
| --- | --- | --- |
| Chrome and Edge, desktop and Android | 111 | |
| Firefox, desktop | 128 | Tailwind's floor; the build target alone would allow 114. |
| Safari on macOS | 16.4 | |
| Safari on iPhone and iPad | iOS 16.4 | |

Some features have a higher or conditional requirement, and each degrades with a message instead of failing silently:

- **Composition video:** recorded as MP4 where the browser can (Safari, and Chrome or Edge 126 and later), otherwise WebM. Without recording support the app falls back to photo-only.
- **Filters on a download (decided 2026-12-05):** every saved image and clip carries the chosen filter in every browser, never silently unfiltered and never refused. Where the browser's canvas applies filters (Chrome, Edge, Firefox) that is used. Where it does not, or Safari's support is unconfirmed, the app probes the canvas once and applies the same recipe itself, on the graphics card (WebGL) and, if that is missing or fails, in JavaScript. Measured in Chrome against its own filter, the own versions differ by at most 3 levels out of 255 (graphics card) or 5 (JavaScript), and render a 1200 px strip in about 0.4 s and a video frame in 4 to 14 ms. The path has been exercised in Chrome by making its canvas ignore filters; it still needs a check on a real iPhone and Mac.
- **Share and Copy image:** each button appears only where the browser supports it; Copy image also needs a secure page (https or localhost).

**Settled (change only if the product owner says so):**

- 2026-12-03 and 2026-12-04, by the product owner: the 31-template [first-release catalog](#first-release-template-catalog) is final for v1 (later templates go to a backlog); the PNG is 1200 px wide with the template's height, named `ephemora-<template-id>.png`; Surprise me chooses within the active category.
- By the current build: local upload ships with camera capture, and the font set is the original serif plus bundled Cormorant Garamond, Inter and Caveat under the SIL Open Font License, plus 61 Google Fonts families loaded on demand (2026-12-21).

**Gallery organization, retention, and deletion (agreed):** A saved creation belongs to at most one owner-managed folder. New saves start unfiled; All creations shows every creation. Keep creations until their owner deletes them. Deleting a folder leaves its images unfiled and visible in All creations; deleting a saved image removes its stored PNG and thumbnail and disables its share link. Guest sign-in from Export returns to the same creation; uploading happens only after the person confirms Save to gallery. A shared folder link shows its current contents, including creations added later, until the owner revokes sharing.

**Backend constraints (agreed):** Gallery records and images use the existing Supabase project. Account deletion removes the account's saved images, folders, custom assets, and share links. The first online-save release limits each account to 25 saved creations and each saved PNG to 25 MB, with the limits shown before saving. Custom backgrounds and stickers accept PNG/WebP up to 5 MB and 4096 pixels per side.
