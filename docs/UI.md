# UI and interaction direction

**Status: working draft.** The root URL opens a landing page where a person chooses a designed template or a blank layout before entering the five-step local journey through template selection, capture/upload, customization, review and export, which is a PNG plus a short composition video when there is motion (see [Frontend](FRONTEND.md#ui-shell-implemented)). Release scope remains provisional. Ephemora's approved application identity is inspired by ephemeral moments and the feeling of an old photo album. Photo output remains open to each person's creative choices.

## Main journey

**Authentication:** Sign in opens a modal over the current app screen; direct `/login` and `/signup` links open the matching dialog over the home screen. The dialog supports email/password sign-in and shows Google OAuth only when the active Supabase environment enables that provider. Sign-up collects first name, last name, username, email, and password; when email confirmation is enabled, it tells the person to check their inbox. Closing the dialog returns to the screen behind it. Authenticated users can sign out from the app header. Sign-in is optional and does not gate the browser-local photo journey. Enterprise SSO remains **Open**.

```mermaid
flowchart LR
  Select[1 Choose look: category and template] --> Source[2 Capture or upload]
  Source --> Customize[3 Customize]
  Customize --> Review[4 Review]
  Review --> Export[5 Export]
  Source -->|retake or replace slot| Source
  Review -->|edit| Customize
  Source -->|camera or file problem| Recovery
  Recovery -->|retry| Source
```

## Screen responsibilities

**Capture and customize controls:** On Capture or upload, show a clearly labeled 0 / 3 / 5 second timer choice before the first camera shot. Default to 3 seconds. The choice can be changed at any time and applies to the next photo; the control is never locked. Keep the timer available when the camera is off, without asking for permission. Show Front / Back choice when camera capture is selected; switching between shots must stop the old stream, start the requested camera, and leave filled slots intact. If Back is unavailable, explain it and offer Front or upload. The live preview, saved still, capture clip, composition preview and downloads must agree on each slot's orientation. In Customize, provide separate font choices for the caption and the selected movable text item, with a sample of each of the four styles (the original serif and three bundled fonts). The current look remains the initial choice.

| Screen | Main content | Essential states |
| --- | --- | --- |
| Choose look | Category tabs, template preview, photo count, progress, Continue | Initial, category changed, template selected, invalid URL selection, empty category |
| Capture or upload | Source choice, camera preview or local file input, filled slots | Permission request, ready, counting, capturing, file validation, denied, unavailable, error |
| Customize | Strip preview and editing controls | Default, edited, processing error |
| Review | Final preview and back/continue actions | Ready, rendering error |
| Export | Separate Download and Save to gallery actions; gallery and sharing actions follow when connected | Ready, exporting, export error, downloaded; online save and failure |

**Gallery direction (implemented locally, cloud deployment pending):** The gallery is a private history with owner-managed folders and an All creations view, including empty, loading, and error states. Uploaded backgrounds and stickers appear in Customize instead of the gallery. Export has separate Download and Save to gallery actions; there is no save checkbox. A guest who chooses Save signs in, returns to Export with their creation intact, then confirms Save to upload. A save stores the finished PNG and thumbnail. A QR code opens a view-only page for one image or a selected folder without recipient sign-in. A share stays active until revoked. Deleting a folder makes its images unfiled; deleting an image removes its stored files and disables its share link.

**Gallery navigation and organization:** Put My gallery in the header. A guest selecting it sees a sign-in prompt. Each saved creation belongs to at most one folder, and new saves start unfiled. All creations includes images from every folder. Owners can create and rename folders, move images between them, and delete folders without deleting their images. A shared folder page reflects current contents, including later additions; the share UI must make that effect clear before enabling it. My gallery shows its use of the personal limit ("2 of 25 creations"), warns in the last fifth ("3 saves left."), and at the limit says to delete a creation to save another.

**Terms and Privacy:** two plain reading pages at `/terms` and `/privacy`, outside the five steps (no step bar), with a "Back to Ephemora" button, a version line, numbered sections, and a link to the other document. While the text is a draft, a note at the top says so and lists the placeholders still to fill. The footer has a Legal group with Terms and Privacy links beside the copyright line; they open the pages inside the app, and still work as normal links for a new tab. The sign-up dialog has a required checkbox, "I agree to the Terms of Service and the Privacy Policy", whose links open in a new tab so the form is not lost; the Google button carries a one-line agreement note.

**Export options:** the Download card shows a native-radio "Image size" group (Standard, Large (2×), Print 4×6 in, Print 2×6 in) and a Transparent background checkbox above the Download button. A one-line summary under the card title always says what will be made (for example "PNG · 1200 × 1800 px · 4×6 in at 300 dpi · transparent background") and adds "Reduced a little so your device can draw it" when Large was capped. Share and Copy image use the same choices, and are offered only once an image matching them has been prepared.

**Taking photos (decided 2026-12-04):** Take photo N starts one countdown and shot, then moves to the next empty slot. When two or more slots are empty, **Take all N** repeats that shot for each empty slot with a one-second pause between shots; each shot keeps the person's timer and records its own clip. While a burst runs the button becomes **Stop** (ends it, including a countdown in progress; a shot already being captured still finishes), and the camera, direction and Turn off controls are disabled. The burst ends by itself when the slots are full or a shot fails. The status line says "Next photo in a moment. Press Stop to finish early." during the pause. Nothing else is configurable.

**Arranging photos on Capture:** below the slot strip, a group named "Arrange photos" holds Earlier and Later buttons (named for the selected slot, for example "Move photo 2 earlier") and a quiet Retake all button. The group shows only when a photo exists. Retake all opens a confirmation dialog with a destructive action, because it discards every photo on the template at once; removing one photo with its X needs no confirmation.

**Saved session:** a slim banner under the header says "Welcome back. Your photos from (the date and time they were saved) are still here, kept on this device only." with **Continue** (only when the person is outside the five steps, for example on the landing page), **Start over** and **Dismiss**. A second banner appears only when the session could not be kept. The footer says plainly that a copy is kept in this browser and is deleted after 7 days or by Start over, and shows a **Clear saved photos** button whenever photos exist. The Capture screen's note says the same in one line. Deleting is always one press, with no confirmation, because the copy is only a convenience and the person can retake or re-upload.

**Implemented capture clip behavior:** Camera capture pairs the still photo in a slot with a silent clip recorded during the countdown (3 or 5 seconds, matching the timer). Uploaded photos have no capture clip. Filled camera slots loop their capture clips together on the Capture screen. Review loops one composition clip, as long as the longest capture clip, with all captured slots moving simultaneously and still-only slots remaining still. The composition clip matches the PNG's frame, filter, caption, and stickers. Export offers that clip alongside the PNG only when at least one slot has motion. If clip recording fails but the photo succeeds, show that the slot has a photo without a clip and offer a retake. The download controls are separate actions.

**Further playback behavior:** Available motion autoplays and loops by default, with one visible Pause/Play control for all motion on the screen. When reduced motion is requested, show stills until Play is pressed. The capture clips mirror the camera view, and countdown numbers are not part of the saved video. If video export fails, the PNG remains downloadable and the person can retry video creation.

On a playback error, sustained stall, or high dropped-frame rate, fall back to stills in that preview and leave Play available to retry. This does not remove the capture clips or the video export option.

The root landing page sits before the five-step progress indicator. It has four sections: a hero, a three-step explanation, a template showcase, and a closing call to action. The template showcase fans out three real catalog templates (4-cut strip, Instant film, Retro grid) filled with the illustrative sample scenes, so it shows the actual product instead of abstract shapes. The top navigation and hero both offer **Choose a template** as the primary action; **Start with a blank page** is the secondary hero action. Template entry opens Choose look as step one; the blank option selects **Create Your Own** and the blank one-photo layout. The showcase includes an interactive, keyboard-operable preview cycling through three fixed sample compositions, with previous/next controls and direct slide buttons. These illustrative samples are separate from personal photos. The landing page uses the same [brand system](#brand-system) as the rest of the app. Motion respects reduced-motion preferences. The five journey steps are **Choose look**, **Capture or upload**, **Customize**, **Review**, and **Export**. Preserve progress when moving backward within a session. Ask for camera permission in context, after the person chooses camera capture. Before the browser prompt, say what will happen (the browser will ask, choose Allow, the picture stays on the device, the camera can be turned off any time); while the prompt is open, say to choose Allow; after a denial, say how to re-allow it from the address bar and offer upload instead. With two or more cameras, show a named Camera picker next to Front / Back. Provide a direct retry action when the browser allows it; otherwise explain how to enable the camera in browser settings. Upload and sharing are built; their remaining open questions are in [Features](FEATURES.md#open-decisions).

**Creation-flow layout (implemented 2026-12-03):** All five steps share one structure, built from the components in [Frontend](FRONTEND.md#ui-library).

- A left-aligned heading block carries a small "Step N of 5" eyebrow, the serif title and one line of help. On phones the progress bar already names the step, so the eyebrow is hidden there.
- A **stage** shows the photo or template: a soft warm spotlight on dotted paper, so the composition is the brightest thing on screen. **Cards** hold controls. On desktop, stage and cards sit side by side and the stage stays in view while the cards scroll.
- **Phone navigation (below 768 px):** a fixed bottom tab bar (Home, Create, Gallery, Business when signed in, Sign in / Sign out) replaces the hamburger menu. The header keeps the larger Ephemora brand and the theme switch. Create stays current on every journey step. The journey action bar sits directly above the tab bar (`--bottom-nav-h`). From 768 px the header carries these actions and the tab bar is hidden. **Open:** not yet reviewed on a real phone, including the home-indicator inset.
- A sticky **action bar** sits at the bottom of every step on every screen size. Back is on the left (icon-only on phones, with an accessible name), and the one forward action is on the right in rosewood. A privacy note sits between them on wide screens and is shown under the content on phones.

The layouts were informed by Canva's template browser, which shows a scannable grid instead of one item at a time, and by VSCO's editor, which gives the photo a full stage and puts compact controls beside it (both reviewed on Mobbin). The live camera view and the composition stay the visual focus. Interaction, recovery behaviour and export output are unchanged.

**Implemented progress treatment:** On wider screens, the five steps sit in equal-width tiles with the current step marked by a rosewood number and completed steps by a sage check. On phones, all five numbered positions stay visible and a separate label names the current step. Completed steps can be used to move back; upcoming steps remain unavailable. A slim rosewood track shows how far the session has progressed.

## Choose look screen

When there is no explicit category or template in the URL, open **Create Your Own** with **Blank · 1 photo** selected. A valid category and template in the URL restore that selection.

- Heading: **A moment to remember.** Supporting copy: **Choose a look for your photos, then make it yours.**
- Top-level categories: **Photostrips**, **Single Photo**, **Frames**, **Create Your Own**, shown as icon segmented tabs. The active category is shown as a raised paper segment.
- Show a large active template preview on a stage with previous/next controls, the template name, and a badge with the photo-count label and position such as `1 / 3`. **Implemented:** every template in the category is also shown as a thumbnail card (preview, name, photo count) beside the stage on desktop and as a swipeable row on phones, so people can compare instead of paging. The selected card has a rosewood ring and `aria-current`; the cards replace the earlier dot buttons and keep their accessible names.
- Make the active template visually clear and provide **Continue with this** as the primary action. A selected template is a starting point; editor controls can change supported visual properties later.
- **Surprise me** (implemented) sits beside the category tabs. Each press shows a different random template from the active category on the stage, so it is always visible before **Continue with this**. It is disabled when the category has only one template.
- **Create Your Own** should start from a blank composition while making its photo count and geometry clear before continuation.

The proposed URL is `/create?category=frames&template=minimal-white`. It identifies only the public selection. A refresh should restore the category and template when those IDs still exist; an unknown ID should fall back to a valid visible choice with clear feedback. This URL behavior can be implemented when navigation is added.

## Responsive layout

- **Mobile selection:** make category navigation horizontally scrollable, center one large template preview, and keep **Continue with this** easy to reach in a sticky bottom area.
- **Desktop selection:** show the active template prominently with neighboring previews at 1024 px and wider, and clear previous/next controls. Below that width, show only the active preview. Each preview fits its available column without changing its aspect ratio. Pagination dots have 44 px touch targets.
- **Mobile capture/editor:** prioritize the camera or strip preview; place the primary action within easy reach and keep editing controls in a compact panel.
- **Phone Customize (implemented):** below the `md` breakpoint (768 px) the strip preview is pinned directly under the sticky header (not at the very top, where the header used to cover it) at about 38% of the viewport height (11 to 18 rem). Below 440 px the tab icons are hidden so all three tab labels fit. Controls sit under it in three tabs: **Look** (frame and filter), **Caption**, and **Stickers and text**. One group shows at a time, so the preview stays visible while a sticker's size, rotation or color is changed. Selecting a sticker or text item on the preview opens the **Stickers and text** tab. The Continue bar is pinned to the bottom. Focus scrolling leaves room for both pinned areas, so a keyboard user's focused control never ends up underneath them. At `md` and wider, which includes a phone held sideways and portrait tablets, the preview sits beside all control groups and there are no tabs.
- **Undo and redo** are icon buttons in the Customize heading row, next to Reset edits, disabled when there is nothing to undo or redo, with accessible names and shortcut hints. They stay visible on phones; Reset edits is hidden there and repeated at the bottom of the controls.
- **Step changes** open at the top of the page and move keyboard focus to the incoming heading after the previous screen exits.
- **Desktop capture/editor:** allow preview and controls to sit side by side where space permits.
- Make previews adapt to available width without changing the composition's export aspect ratio.
- Check landscape orientation and small viewports before calling a screen complete.

## Brand system

**Status: implemented 2026-12-03.** References were the Refero style library (in particular its "warm editorial on cream" entries) and Mobbin screens from Canva and VSCO. The direction keeps Ephemora's warm ivory and album mood but gives it one confident action colour and clearer hierarchy. Tokens live in `core/frontend/src/styles/index.css`; how components use them is in [Frontend](FRONTEND.md#ui-library) and [ADR 0002](adr/0002-ui-library-shadcn.md).

**Identity.** The mark is a three-frame photostrip, tilted as if just pulled from the booth, on a rosewood rounded tile. It is also the favicon (`public/favicon.svg`). The wordmark "Ephemora" is set in Cormorant Garamond SemiBold. The header holds the mark, wordmark and up to three actions. Header and footer run the full window width, so the logo sits at the left edge and actions at the right edge, with no centred maximum width; the footer is a slim light bar with the privacy promise ("Made here. Kept by you.") so it never competes with a photo. A keyboard skip link goes directly to the main screen.

**Colour rules.** The light palette is "Refined Rosewood" and the dark palette is "warm dark", both chosen 2026-12-03. Every screen colour comes from these tokens; components never hard-code a colour, so a theme only redefines the token block.

| Role | Token | Light | Dark | Use |
| --- | --- | --- | --- | --- |
| Canvas | `--background` | `#FAF8F5` | `#171412` | Page background |
| Card | `--card` | `#FFFFFF` | `#211D1A` | Cards, inputs, dialogs. Cards float on the canvas, never the reverse |
| Ink | `--foreground` | `#1F1B18` | `#F3ECE4` | Headings and body text |
| Muted ink | `--muted-foreground` | `#6B625B` | `#A89C90` | Help text and labels (5.6:1 light, 6.7:1 dark on the canvas) |
| Rosewood | `--primary` | `#9B4F43` | `#D98A7C` | The one forward action per screen, the current step, focus ring, selection. Text on it is white in light (5.8:1) and `#1D1411` in dark (6.8:1) |
| Blush | `--blush` | `#F4E1DA` | `#3A2A26` | Selected and highlighted backgrounds |
| Sage | `--sage` | `#5E6E52` | `#A3B394` | Done and verified states, the privacy cue |
| Quiet fill | `--secondary` | `#F3EFEA` | `#2A2521` | Segmented-control tracks and quiet fills |
| Hover wash | `--accent` | `#F5F0EA` | `#2F2925` | Hover backgrounds (shadcn meaning of "accent") |
| Hairline | `--border` | `#EBE5DE` | `#332D28` | Card and divider lines |
| Destructive | `--destructive` | `#B3261E` | `#F2867E` | Delete and remove actions, error text; notices use it at 10 % as a wash |
| Paper | `--paper` | `#FFFFFF` | `#FFFFFF` | Printed things (photo cards, sample prints) stay white paper in both themes |

Champagne `#B99B7B` stays for small decorative details only. Never use rosewood for more than one button on a screen. Secondary actions are paper buttons with a hairline, and tertiary actions are ghost buttons. The stage, hero wash, dialog backdrop and shadows also have per-theme tokens (`--stage-*`, `--hero-wash`, `--backdrop`, `--elev-*`); in dark mode the stage is a neutral grey so photos are not tinted, and shadows are black instead of warm brown.

**Dark mode.** The theme follows the device setting until the person picks one with the header toggle, which cycles System → Light → Dark (in the phone menu it reads "Theme: …"). The choice is saved in localStorage under `ephemora-theme` (`system`, `light` or `dark`); it is a UI preference only and holds no personal data. A small script in `index.html` applies the saved or system theme before first paint so the page does not flash. Captured photos, templates and exports are never recoloured by the theme.

**Type.** UI text is Inter, and display headings are Cormorant Garamond at weight 500. Both are bundled in `public/fonts` under the OFL, so no font request leaves the browser. The step title is 2–2.75 rem, labels are 0.875 rem, and group labels are small uppercase muted text. If the person's browser sets a smaller default font size, the rem-based layout follows it.

**Shape and depth.** The base radius is 14 px: cards use 14–18 px, buttons and tabs are pills, and stages use 16 px. Shadows are faint (`shadow-xs`, `shadow-card`, backed by `--elev-xs` and `--elev-card`). A heavier lift (`shadow-lift`, `--elev-lift`) is reserved for the photo or template being worked on. Paper grain sits beneath the content at 5 % opacity and never alters captured or exported photos.

**Motion.** Steps fade and rise by 12 px, thumbnail cards rise slightly on hover, and buttons press to 98 %. Everything runs under `MotionConfig reducedMotion="user"` and the reduced-motion CSS override.

Style choices such as monochrome, pastel and vintage belong to the photo customization tools; the application shell supports all of them.

## Accessibility review for every screen

- Semantic buttons, labels, visible focus, and a logical keyboard order.
- Category controls and template navigation need keyboard access and an announced active selection; the carousel must not require dragging.
- **Implemented:** category, source and mobile editor tabs use Left/Right arrows and Home/End with one tab stop per list. Focusing a decoration opens its controls; Enter/Space selects it, arrows move it and Delete removes it.
- Text status for countdown, capture progress, and errors; do not rely on color or animation alone.
- Touch targets large enough for comfortable use and no hover-only essential action.
- Camera preview and final composition have appropriate accessible names or descriptions; decorative elements stay out of the accessibility tree.
- Check contrast and zoom behavior against the eventual design tokens.

## Open design questions

- Whether the photostrip mark (2026-12-03) needs a dedicated wordmark lockup for print and share pages.
- Initial photo style presets and how users can mix their elements.
- Whether the phone editing layout (see Responsive layout above) needs more than three tabs once more editing tools exist. The current layout keeps the preview in view while any control is adjusted.

## Remaining visual review

Review the landing page and Choose look on desktop and mobile with the Ephemora palette, including an active Photostrips template, a Frames template, Create Your Own, an invalid or empty selection state, and the sticky mobile action. Then review Capture or upload with permission, ready, filled-slot, and recovery states.
