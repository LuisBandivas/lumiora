# Coding and verification guide

**Status: proposed.** This gives human and AI contributors a shared loop during early development. Adjust it when real constraints appear.

## Work loop

1. Pick one user-visible outcome from [Features](FEATURES.md) and identify its relevant UI states.
2. Inspect the current code and scripts; write down any open decision the outcome depends on.
3. Make the smallest complete change, including error and recovery behavior where the feature needs it.
4. Verify with the available checks and a focused manual browser pass for camera or visual behavior.
5. Update the relevant planning document when the implementation settles a decision.

For AI-assisted work, give the agent a concrete outcome, relevant files or docs, constraints, and a completion check. Ask it to report changed files, commands run, and remaining open decisions. Review camera permissions, photo handling, and any network transfer especially carefully.

## Code conventions

- Use TypeScript types for session data and feature boundaries; avoid `any` where the shape is known.
- Keep React components focused on rendering and interaction. Put camera lifecycle and pixel rendering behind small functions or hooks with clear inputs and outputs.
- Use accessible HTML elements before custom controls.
- Handle loading, empty, permission, and failure states where a feature can reach them.
- Name concepts consistently with the feature and architecture documents: session, template, image slot, edit settings, strip.
- Keep dependencies purposeful. Add a library when it removes meaningful complexity, and record why if it changes an architecture boundary.
- Build UI from the shadcn/ui components in `src/components/ui/` and the semantic colour tokens. Do not add bespoke button, input or tab CSS or hard-coded colours (see [Frontend](FRONTEND.md#ui-library) and [ADR 0002](adr/0002-ui-library-shadcn.md)).

## Testing and TDD

Use test-first development when behavior can be specified before UI implementation: session transitions, template selection and URL validation, slot geometry, retake logic, and export composition are good candidates. Start with a failing behavior test, implement it, then refactor. For exploratory visual work, build a small slice, inspect it in the browser, and add focused tests around stable behavior afterward.

Vitest is the test runner (`src/**/*.test.{ts,tsx}`). Logic tests run in node. A component test (`*.test.tsx`) starts with `// @vitest-environment jsdom` and uses React Testing Library and `user-event` (set up in `src/test/setup.ts`, which also gives jsdom a minimal `<dialog>`); mock the API modules with `vi.mock` and assert on what a person sees and can do, including keyboard use. Component tests cover the Business, Events and Export screens. Pull logic that can be tested out of components into pure functions, as with `resolveSelection`, `placePhotos` and `compositionGeometry`, and test those. Favor tests of behavior and visible outcomes over tests that repeat the code's internal structure. Browser and device checks are needed for permission handling, responsive layout, and download behavior; unit tests alone cannot cover those browser interactions.

## Available checks today

Run from `core/frontend`:

```text
npm run lint
npm run build
npm test
```

`npm run build` includes TypeScript checking. `npm test` runs the unit and component tests (274 at the last count): the template catalog and its geometry, selection URL validation, photo slot placement, edit and overlay data, upload overlap/cancellation/error recovery, role permissions, and the colour and logo rules for branding, host and domain rules, and the Team, Events, Links, Business, Branding and Custom domain settings, client share page, custom-host screen, Export and My gallery screens with their shared photo grid and viewer. Backend checks (`supabase test db` and `npm test` in `core/backend`) are described in `core/backend/README.md`. On Windows with PowerShell script execution disabled, use `npm.cmd` for these commands. Report any check that could not run and why.

There is no automated browser test in the repository. The camera, upload, drag, export and responsive behavior were checked once by hand-driving Edge with Playwright and a fake camera (26 steps across the whole journey on desktop and a 390 px phone, including a real PNG download compared with the preview). That script is not committed. Adding browser automation to the project is still **Open**; until then, repeat that pass in a real browser after changes to capture, the editor or export.

The 2026-11-20 browser pass used headless Edge and a temporary local Playwright script. All 18 templates of that time fit at 320, 768 and 1280 px with their aspect ratios preserved. It also verified wide-template Customize/Review/Export layouts at those widths, heading focus, tab navigation, keyboard decoration selection/movement/deletion, upload placement after slot changes, cancellation and URL cleanup during decoding, fake-camera capture and a successful PNG download. Mobile screenshots were inspected. Safari, Firefox, physical-camera behavior and touch dragging were not rechecked in this pass.

The 2026-12-03 UI refresh (shadcn/ui adoption, brand system and journey layouts) passed lint, build and all 270 tests, followed by a Chrome pass at 1874 px and in a 390 × 780 px frame. The Chrome profile's default font size was 12 px, so 16 px was forced on the page for review screenshots. The pass checked:

- Category tabs with the keyboard (arrow keys, Home) and the template thumbnails.
- Upload into every slot, with the progress badge and Continue enabling.
- Adding a sticker and text item, with the pinned preview below the header on phones.
- Review.
- Export layout, and the guest gallery state.
- The sign-in dialog, including closing with Escape.

PNG download, camera capture and signed-in screens (gallery content, Business, Team, Events) were not exercised in the browser; they are covered only by their component tests.

The 2026-12-03 palette and dark-mode change (Refined Rosewood light palette, warm dark palette, theme toggle, full-width header and footer) passed lint, build and all 274 tests, including the theme rules in `app/theme.test.ts`. In Chrome at 1874 px, it was checked that:

- The page followed the device's dark setting on first load.
- The toggle switched to Light, saved `light`, and updated `theme-color`.
- Dark survived a reload.
- The landing page, Choose look, guest gallery and sign-in dialog looked right in dark mode.
- (Superseded: the phone menu that showed "Theme: Dark" was replaced by a bottom tab bar; the header theme switch is icon-only on phones.)

Capture, Customize, Review, Export and the signed-in screens were not looked at in dark mode.

The 2026-12-04 backlog work (auth session handling, template change after capture, undo/redo, session persistence, camera picker, share and copy, date stamp, counters) passed lint, build and all unit and component tests (365 at the end). Session persistence was also checked in Chrome against the real IndexedDB: two uploaded photos were saved (as PNG blobs), survived a reload, came back in order with Continue enabled, and Clear saved photos deleted the saved copy and the banner. The photos were synthetic images made in the page. Not checked in the browser: auth refresh against a real expired session, camera capture and the camera picker, Share on a phone, undo and redo by clicking, and persistence in Safari and Firefox, so storage limits there are untested.

The later 2026-12-04 work (burst capture, export options, 12 filters, 12 stickers, 13 layouts, the Terms and Privacy draft) passed lint, build and all 422 unit and component tests. In Chrome it was checked that: the generated PNGs have the expected sizes, filenames and transparent corners for every export option (the download click was intercepted, so no file was saved); a Noir contact-sheet PNG has all six photos grey on the Midnight frame; the sticker and filter sheets were inspected by eye, which found and fixed three faults (note and bow winding, Cool and Dusk hue shift, Terracotta contrast); the new layouts show correctly in Choose look; and the legal pages, footer links and the sign-up agreement checkbox work. Not checked in the browser: burst capture and the camera picker (they need a physical camera), Share and Copy on a phone, and anything in Safari or Firefox.

The 2026-12-05 change to save filtered images and clips in every browser passed lint, build and all 452 unit and component tests. It was checked in Chrome as follows. All 17 looks were compared pixel by pixel with Chrome's own canvas filter over a 65,536-colour sweep: the JavaScript version differs by at most 5 levels out of 255 (average about 1), and the WebGL version by at most 3. Crop and mirror from the WebGL path matched the native canvas exactly. The real PNG renderer and the real video renderer were then run with Chrome's canvas filter made to do nothing (a stand-in for Safari): the PNG came out filtered and within 3 levels of the native result in about 0.4 s, and the video came out as a correct-length MP4 with the filter applied. Measuring frames showed that reading pixels back made the JavaScript path too slow for video (up to 136 ms a frame), and that uploading an image to the graphics card costs about 10 ms each time, which led to the WebGL path and the cached still textures (now 4 to 14 ms a frame). Not checked: a real Safari or iPhone, and a clip recorded from a real camera.

The 2026-12-21 photo framing, orientation, Google Fonts and frame styles work passed lint and build, and 638 of 639 unit tests; the one failure (`placePhotosLocked.test.ts`, a photo landing in the locked duet slot) fails the same way on the commit before this work and is still **Open**. New tests cover the crop maths (including that the CSS preview and the canvas crop show the same window), turning templates, the font catalogue, and every frame style's drawing. In headless Edge, a temporary page (not committed) drew every frame style on a 3-cut strip, on white and black frames, turned and not, beside the real PNG from `renderComposition`, with zoomed and shifted photos and a Google font caption: preview and PNG matched for all eight styles, and Choose look showed the style cards and the orientation choice. Not checked: dragging and pinching photos by hand, the Customize Photos tab with real photos, the video export with a frame style, phones, Safari and Firefox.

## Change review

A feature is ready for review when its acceptance criteria are demonstrable, relevant failures have recovery paths, keyboard and touch use have been considered, and the checks above pass. Leave unresolved product choices in the docs as **Open** rather than silently deciding them in code.
