# 0004 — Approval-gated business access

**Status:** Proposed (2026-12-05). Nothing below is built. It amends point 1 of [ADR 0001](0001-workspace-tenancy.md), which says a user can create business workspaces self-serve. Items marked **Open** are unresolved.

## Context

Business workspaces use storage, email and, with [ADR 0003](0003-event-guest-contributions.md), possibly SMS. There is no billing yet, and entitlements and plans are Phase 9 in ADR 0001. If anyone can create a business workspace, anyone can use these resources for free, with no limit other than the interim 500 photos per workspace.

Choosing "business" at sign-up would not help, because it is a statement by the user and not a check by Ephemora.

## Decision

1. **Business is by approval until billing exists.** A user may create a business workspace only after an Ephemora administrator has approved their account. Personal use, My gallery, sharing and everything else are unchanged and need no approval.
2. **Request flow.** A signed-in user without approval who opens Business lands on a "Request business access" screen. The request is created in Ephemora through this form, never by email. The form asks for a business name, a contact (prefilled from the account), and a short description of intended use. The screen shows the state of the request: pending, approved or declined. The result is sent to the user by email. A declined user can submit a new request.
3. **Who sees the Business area.** The Business button stays visible to every signed-in user. Users who are approved, or who belong to at least one business workspace, open the Business area. Everyone else lands on the request screen. A person invited into a workspace is a member and needs no approval; the invitation is the approval (ADR 0001, point 3).
4. **The database enforces it.** `create_business_workspace` refuses an account that is not approved. Hiding the menu is a convenience, not the protection. An approved flag cannot be set by a client.
5. **Approval belongs to the account**, not to a workspace. An approved account may create business workspaces up to a limit, 3 to start. The limit is a platform setting that administrators can change without a deployment (see [ADR 0003](0003-event-guest-contributions.md), decision 15). Removing approval stops new workspaces and does not touch existing ones; ending an existing workspace is a separate administrative action.
6. **Administrators.** Ephemora administrators are not workspace roles. They are a small set of accounts listed in one database table, changed only by the project owner in the Supabase dashboard. Workspace owners and admins have no say in who is approved.
7. **First version is manual.** Requests are rows that an administrator reviews in the Supabase dashboard, setting the status and approved flag. A small review page inside Ephemora is a later step. The outcome is sent to the user by email, and the request screen also shows the current state. Administrators get an email when a new request arrives, so requests do not wait unseen.
8. **Replaced by entitlements later.** When billing and `workspace_entitlements` exist (Phase 9), approval is replaced or supplemented by plans. The request, approved flag and status should be small enough to remove without affecting workspaces.
9. **Local-first is unchanged.** Capture, editing and export never depend on approval. Contributing to an event (ADR 0003) needs only a signed-in account, not business approval.

## Consequences

- There is a manual step before a business can start, which slows onboarding. This is acceptable while the number of businesses is small and billing does not exist.
- The project owner becomes the review bottleneck. A request that is not answered looks like a rejection, so the pending state should say what to expect.
- Existing business workspaces created under the self-serve rule must be handled. Their owners should be marked approved by a one-time backfill so they keep access (**Open**: confirm how many exist).
- Declined requests carry a reason the user can read. A declined user can reapply; whether they must wait first is **Open**.
- Storing a business name and a description of use is personal data. It stays in the account's own rows, is deleted with the account, and is readable only by the user and administrators.

## Required before building

- Pgtap tests: an unapproved account cannot create a workspace; a client cannot set the flag or the status; an administrator is distinguishable from workspace owners and admins; a removed approval leaves existing workspaces working.
- A decision on the existing business workspaces (see Consequences) before the migration runs against the hosted project.

## Build status (2026-12-05)

The database gate and the request screen are built and verified locally; see [the plan](../PLAN-event-contributions.md), Phase B. Not yet built: the outcome and administrator emails, and a waiting period before reapplying. Deployed nowhere. The ADR stays Proposed until the hosted rehearsal.

## Open

- Whether a declined user must wait before reapplying. Recommendation: a short wait, such as 7 days, to avoid repeated requests.
- The email service and wording for outcome messages. It is the same service ADR 0003 needs for one-time codes.
- How many administrators to start with. Recommendation: two accounts, so a request is never stuck on one person.
- Whether approval should expire or be reviewed periodically.
- Whether the Business button should look different, such as a small lock, for users who are not approved.
