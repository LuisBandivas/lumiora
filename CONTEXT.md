# Photo creation context

Language for the browser photo-creation journey.

## Language

**Capture clip**:
A three-second video paired with a camera photo in one image slot. It records the countdown immediately before that photo is taken.

**Composition clip**:
One playable video of the complete chosen template, with its image slots arranged together. Camera-filled slots use their capture clips; uploaded or photo-only slots show still images.

**Auth session**:
The optional Supabase identity session for sign-in. It is separate from the temporary photo session, and it does not store or upload photos.

**Sample composition**:
A fixed illustrative photo arrangement shown to preview Ephemora's templates. It is separate from a person's temporary photo session and is not their personal content.

**Gallery**:
An account owner's folder-style history of creations they explicitly chose to save online. It is private unless the owner shares an image or gallery.

**Saved creation**:
A finished photo composition the person opted to keep in their online gallery. Its first online representation is a PNG and thumbnail; it is distinct from an uploaded template or sticker used while customizing.

**Gallery folder**:
A collection the account owner creates and names to organize saved creations. A creation belongs to at most one folder; All creations shows every creation.

**Ephemora**:
The product name, used everywhere a person or a document refers to the product, including the export filename (`ephemora-<template-id>.png`). Decided 2026-12-03. "Lumiora" survives only as a technical identifier that is costly to rename: the GitHub repository (`LuisBandivas/lumiora`), the local Supabase project id and its Docker container names (`supabase_edge_runtime_lumiora`), and the working folder. Do not use it in product copy or document titles.

**Workspace**:
The ownership boundary for saved content (`workspace_id` on photos, galleries and shares). Every account has a personal workspace; a person can also create or join business workspaces. Access follows membership and role, the same rules for personal and business. See [ADR 0001](docs/adr/0001-workspace-tenancy.md).

**Business workspace**:
A workspace for a photobooth business. It owns its events, their galleries and photos, and its team.

**Operator**:
A signed-in business member who runs events and saves photos into them. Cannot manage the team or events.

**Event**:
A business booking (name, optional date and client name, active or archived). It owns exactly one gallery.

**Gallery**, in the data model, is a `gallery_folders` row. A personal gallery is a folder the person created; an event gallery is a folder tied to one event and managed only through the event functions. (The table keeps its name; renaming it is not planned.)

**Uploader**:
The person who saved a photo, recorded in `owner_id` on `gallery_creations`. Despite the column name it does not decide who owns the photo: the photo's `workspace_id` does.

**Share link** _(stored in `gallery_shares`)_:
An opaque, revocable token granting view-only access to one gallery or one creation, never to a workspace. Owners and admins create them; clients need no account.

**Branding** _(stored in `workspace_settings`, business workspaces only)_:
A business's logo, accent colour and welcome message, shown only on its clients' share pages. An event can replace the welcome message with its own (`events.welcome_message`). "Powered by Ephemora" always appears. Branding never changes what a link can access.

**Custom domain** _(stored in `workspace_domains`, business workspaces only)_:
A subdomain a business owns, such as photos.yourstudio.com, that serves its clients' share pages and nothing else. It is verified by two DNS records (a TXT challenge and a CNAME), and it changes only the host of a link: the share token still decides access.

**Custom asset**:
A background image or sticker uploaded by a person for use on the Customize screen. It is distinct from a finished creation in the gallery or a template's slot layout.
