# Backend boundary

This folder contains the Supabase database migrations and Edge Functions for the gallery. There is no separate Node server to start.

Supabase Auth for this browser app runs in `core/frontend` with the publishable key. Add backend code here only when a feature needs server-side work, such as privileged operations or integration secrets. Backend endpoints must verify the caller's Supabase access token before handling user-specific requests. Never expose a service-role key or other server credential through Vite or a `VITE_` variable.

## Hosted Supabase deployment

The frontend uses the hosted Supabase URL and publishable key in the ignored `core/frontend/.env.local`. No local Supabase stack or backend server is required to run the frontend; a local stack is only for verification (see below). The gallery schema and Edge Functions are still pending deployment to the hosted project.

From `core/backend`, install dependencies with `npm.cmd install` on Windows. Sign in with `npx.cmd supabase login`, then link the project with `npx.cmd supabase link --project-ref <project-ref>`. Confirm the project ref matches the URL in `core/frontend/.env.local` before changing the remote database. Review the SQL files in `supabase/migrations/`, preview pending migrations with `npx.cmd supabase db push --dry-run --remote`, then apply them in order with `npx.cmd supabase db push --remote`. Deploy the functions with `npx.cmd supabase functions deploy shared-gallery` and `npx.cmd supabase functions deploy delete-account`. Their JWT settings are in `supabase/config.toml`. Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to hosted Edge Functions; never put the service key in the frontend.

If the earlier migrations were run directly in the Dashboard SQL Editor, the CLI may not know they were applied. For the custom asset upload fix, run only `20261126150300_fix_custom_asset_upload_policy.sql` in the same SQL Editor; do not push all historical migrations over an existing schema.

In the hosted project's Authentication URL Configuration, allow the frontend's `/login` callback URL for local development and the production site. Keep Google enabled in the hosted project's Auth providers if using Google sign-in. Restart Vite after changing `.env.local`.

After deployment, verify with two accounts: each should see only its own folders, images, and custom assets, and each should be unable to read the other's private Storage paths. Check save, download, move, deletion, size and count limits, QR access, revocation, new images appearing in shared folders, and account deletion. The public share function should return 404 after revocation. Browser/device verification for custom-image preview and export is still required.

## Verify locally (Docker required)

Use a local stack to test migrations, RLS and the Edge Functions without touching the hosted project. From `core/backend`:

1. `npx.cmd supabase start`.
2. `npx.cmd supabase db reset`. Always reset before verifying: `start` can restore an older local volume that is missing recent migrations and make checks pass or fail for the wrong reason.
3. `npx.cmd supabase test db` runs the pgTAP tests in `supabase/tests/database/` (two-user isolation, Storage policies, limits, workspaces, events, galleries and branding). Storage refuses direct SQL deletes, so file removal is covered by the API tests in `tests/` (`npm.cmd test`). Run pgTAP on a freshly reset database (`supabase db reset`); leftovers from API tests can make it fail.

The custom-domain API tests (`tests/domains-api.test.mjs`) check DNS against a stub resolver instead of the internet. Create the git-ignored `supabase/.env` with `DNS_RESOLVER_URL=http://host.docker.internal:54399/dns-query`, then restart the stack (`npx.cmd supabase stop`, `npx.cmd supabase start`); `config.toml` passes it to the function. A newly added function also needs a stack restart. After editing an existing function, `docker restart supabase_edge_runtime_lumiora` is enough.

**Platform settings.** `public.platform_settings` holds numbers an administrator changes without a deployment (the business workspace photo limit, 2,000 by default, and the defaults for event cap, expiry and workspaces per approved account; see ADR 0003, decision 15). Clients cannot read or write it. On the hosted project, edit it in the SQL editor, for example `update public.platform_settings set value = 3000 where key = 'workspace_photo_limit';`. The change applies to the next photo saved, and a workspace already over a lowered limit keeps its photos but cannot add more. Safety limits that need a deployment are listed in `supabase/.env.example`.

**Approving business access.** People request business access in the app (ADR 0004); there is no review page yet, so an administrator decides in the Supabase SQL editor. Nothing is emailed yet.

```sql
-- Requests waiting for a decision
select r.id, u.email, r.business_name, r.contact, r.intended_use, r.created_at
from public.business_access_requests r join auth.users u on u.id = r.user_id
where r.status = 'pending' order by r.created_at;

-- Approve (this creates the approval)
update public.business_access_requests set status = 'approved', decided_by = '<your user id>' where id = '<request id>';

-- Decline (a reason is required, and the person reads it)
update public.business_access_requests set status = 'declined', decision_reason = 'Please add more detail', decided_by = '<your user id>' where id = '<request id>';

-- Remove approval later: no new workspaces, existing ones keep working
delete from public.business_access where user_id = '<user id>';

-- Add an administrator (the list to notify once email exists)
insert into public.platform_admins (user_id) values ('<user id>');
```

A decided request cannot be changed; the person sends a new request instead. The number of business workspaces one approved account may create is the `max_business_workspaces` platform setting (3). The migration approves the owner of every business workspace that already exists, so nobody loses access; on the hosted project, check `select count(*) from public.business_access;` after applying it.

**Emailed one-time codes (ADR 0003).** The local stack is set in `supabase/config.toml` (`[auth.email]`, 10-minute codes, and the `magic_link` and `confirmation` templates, both `supabase/templates/email-code.html`). Mail goes to the local Mailpit inbox at the `MAILPIT_URL` shown by `npx supabase status`, and `tests/email-code-api.test.mjs` reads the code from it. After changing auth settings, restart the stack (`npx supabase stop`, then `start`).

The hosted project does not read `config.toml`. Set it in the dashboard, under Authentication:

1. **Email Templates, "Magic Link" and "Confirm signup":** include the code and keep the link, for example the contents of `supabase/templates/email-code.html`. Both templates matter: an existing account's code comes from "Magic Link" and a new account's first code from "Confirm signup". Keep `{{ .ConfirmationURL }}` in "Confirm signup", or password sign-ups that confirm by link stop working. Without `{{ .Token }}` in a template, that email carries no code.
2. **Providers, Email:** OTP length 6 and OTP expiration 600 seconds. The app tells people 6 digits and 10 minutes (`features/auth/emailCode.ts`), so change both together.
3. **SMTP Settings:** a custom sender. The built-in sender is limited to a few emails an hour, which an event would exhaust.

**Event contributions (ADR 0003).** Signed-in people add photos to a business event through the `event-contribution` function; they never get table or Storage access. Deploy it with `npx.cmd supabase functions deploy event-contribution` (its JWT check is off in `config.toml` because it checks the session itself; some calls are anonymous) and redeploy `shared-gallery`, which now lists approved photos only. Limits that need a deployment are the `CONTRIBUTION_*` names in `supabase/.env.example` (set them as hosted secrets only to change the defaults); the event cap, expiry and defaults are per event and in `platform_settings`. The API tests expect the local `supabase/.env` to set `CONTRIBUTION_MAX_PHOTOS_PER_ACCOUNT=3`, `CONTRIBUTION_ACCOUNT_RATE_SECONDS=1` and `CONTRIBUTION_MAX_PHOTO_BYTES=300000`, then a stack restart. The host functions need a signed-in owner or admin session (they check `auth.uid()`), so the SQL editor cannot call them; until the host screens exist (Phase E), only the tests exercise them.

**Service-role privileges.** A hosted project can give `service_role` no `SELECT`, `INSERT`, `UPDATE` or `DELETE` on tables in `public` (only `TRUNCATE`, `REFERENCES` and `TRIGGER`), unlike a local stack, so a function that reads a table with the service key fails there with "permission denied" while passing every local test. Whenever an Edge Function starts reading or writing a table, grant exactly that privilege in a migration (see `20261202200000_service_role_grants.sql`) and add the table to `supabase/tests/database/service_role.test.sql`. To see what a hosted project has, run `select table_name, string_agg(privilege_type, ', ') from information_schema.role_table_grants where grantee = 'service_role' and table_schema = 'public' group by 1;`. A function that hides its database errors makes this hard to spot, so log the cause (as `shared-gallery` now does).

For custom domains on hosted, deploy `verify-domain` (`npx.cmd supabase functions deploy verify-domain`) and redeploy `shared-gallery`. Optional function settings: `DNS_RESOLVER_URL` (default Cloudflare DNS-over-HTTPS), `DOMAIN_CNAME_TARGET` (default `cname.vercel-dns.com`) and `APP_HOSTS` (extra hostnames that count as Ephemora's own). A verified domain must also be added by hand in the Vercel project's Domains page; see ADR 0001, Phase 8.
4. `npm.cmd test` runs the files in `tests/` against the running stack: `edge-functions.test.mjs` (share tokens, revocation, no-store headers, account deletion), `workspaces-api.test.mjs` (business workspaces over the real API) and `events-api.test.mjs` (events, business photos, Storage rules and client links). They refuse to run against a non-local URL.
5. **After editing a function in `supabase/functions/`, run `docker restart supabase_edge_runtime_lumiora`.** On Windows the local runtime can keep serving the old code, and tests then fail for no visible reason. `supabase db reset` restarts it too.

To point a local frontend at this stack, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the shell (values from `npx.cmd supabase status`) before `npm.cmd run dev`; shell variables override `.env.local`, which can point at the hosted project.

## Run the frontend on Windows

From `core/frontend`, use `npm.cmd run dev`. The browser connects directly to the hosted Supabase project configured in `.env.local`; no process from `core/backend` needs to run.
