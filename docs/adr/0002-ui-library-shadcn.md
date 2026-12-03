# 0002 — shadcn/ui as the application UI library

**Status:** Accepted (2026-12-03). Items marked **Open** are unresolved.

## Context

The frontend grew three parallel styling systems: Tailwind utilities written inline per screen, bespoke CSS component classes (`.gallery-btn`, `.gallery-input`, `.landing-button`, `.site-link`, `.journey-*`), and hard-coded hex colours. Buttons, inputs and tabs looked and behaved slightly differently on every screen, nothing carried visual priority, and several text colours failed WCAG AA contrast (for example white on the old dusty rose `#a96f66`, about 3.9:1).

The options considered were Mantine, shadcn/ui and React Bits.

- **Mantine** ships its own styling engine and theme object. It would sit beside Tailwind 4 instead of replacing anything, so the app would have two ways to style a button.
- **React Bits** is a collection of animated effects, not a component system. It does not cover buttons, inputs, tabs or dialogs.
- **shadcn/ui** is Tailwind and Radix source code copied into the repository and themed through CSS variables. It uses the Tailwind 4 setup the app already has, the components are owned and editable, and it adds only small runtime packages.

## Decision

1. **shadcn/ui is the UI library for every screen.** Components live in `core/frontend/src/components/ui/` (lower-case file names, shadcn convention) and are imported through the `@/` alias, for example `import { Button } from '@/components/ui/button'`. `components.json` is configured, so further components can be added with `npx shadcn@latest add <name>`.
2. **Theme through shadcn's semantic tokens** (`--background`, `--foreground`, `--card`, `--primary`, `--secondary`, `--muted`, `--muted-foreground`, `--accent`, `--border`, `--input`, `--ring`, `--destructive`) plus three brand tokens (`--blush`, `--sage`, `--champagne`). Values are in `src/styles/index.css`. `accent` keeps shadcn's meaning (a subtle hover wash). The brand action colour is `primary`.
3. **No new bespoke button, input or tab CSS.** Use `Button` (variants `default`, `secondary`, `outline`, `ghost`, `ink`, `destructive`, `destructive-outline`, `link`; sizes `sm`, `default`, `lg`, `icon`, `icon-sm`), `Input`, `Textarea`, `NativeSelect`, `Label`, `Card`, `Badge`, `SegmentedTabs` and `ChoiceGroup`.
4. **Keep native accessibility where it already works.** Dialogs stay native `<dialog>` elements with `showModal()` (browser focus trap, Escape and inert background) and get the shadcn Dialog look. `SegmentedTabs` keeps the existing roving-tabindex keyboard handler (`tabNavigation.ts`) instead of switching to Radix Tabs, so the current tests and keyboard behaviour are unchanged. `ChoiceGroup` stays native radio inputs.
5. **Icons** come from the Lucide set bundled in the already-installed `react-icons` (`react-icons/lu`), which is shadcn's default icon family. Another icon package is not added.
6. **Photo style presets stay separate.** Frame colours, filters and sticker colours in `features/editor/presets.ts` are content, not UI tokens, and must not read from the theme.

## Consequences

- New dependencies: `class-variance-authority`, `clsx`, `tailwind-merge`, `@radix-ui/react-slot`. A vendored component may need small edits when shadcn publishes a newer version. There is no automatic upgrade.
- Legacy names `surface`, `canvas`, `ink` and `line` remain as Tailwind colour aliases of the new tokens so older markup keeps working. Prefer the semantic names in new code.
- Some feature-specific CSS remains in `index.css` (landing hero art, gallery grid and viewer, mobile menu). It must use the tokens, not new hex values.
- Dark mode (decided 2026-12-03): a `.dark` class on `<html>` redefines the token block, with the warm dark palette in [UI](../UI.md#brand-system). Tailwind's `dark:` variant is mapped to that class. The theme follows the device until the person picks one; the choice is stored in localStorage.
- **Open:** whether to adopt Radix Dialog or Popover when a screen needs something the native element cannot do, such as anchored menus.
