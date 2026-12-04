# Ephemora frontend

This is Ephemora's Vite, React, TypeScript, and Tailwind frontend. It implements template selection, local camera capture and upload, customization, review, and PNG download. Product decisions and remaining open choices are in [the planning documents](../../docs/README.md).

## Local development

From `core/frontend`:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Camera access starts only when requested; photos stay in this browser (never on a server), and a copy of the current session is kept in the browser's own storage for up to 7 days so a refresh does not lose it. Use Start over or Clear saved photos to delete it.

## Checks

```sh
npm run lint
npm run build
npm test
```

`build` includes TypeScript checking. Vitest covers the session helpers, templates, edits and upload lifecycle; see [coding guidance](../../docs/CODING.md). Use `npm.cmd` on Windows if PowerShell blocks `npm.ps1`.

## Environment

Supabase Auth reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from `.env.local`; copy the names from `.env.example`. The optional account flow requires these public client values, but the local photo journey still works without them. Never put private service credentials, including a service-role key, in Vite client variables.
