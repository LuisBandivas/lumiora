# 0003 — Signed-in contributions to an event gallery

**Status:** Proposed (2026-12-05, revised the same day to require sign-in). Nothing below is built. It amends points 3 and 6 of [ADR 0001](0001-workspace-tenancy.md). Items marked **Open** are unresolved.

## Context

At an event, many people may use Ephemora on their own phones. The host wants their photos in one place, the event's gallery. Today a business event owns one gallery, but only workspace members can add to it, and share links are view-only.

Photos stay local unless a person chooses to save them. A shared gallery must not change that, so saving to an event is always an explicit action.

An earlier draft allowed anonymous uploads. Without an account the server cannot tell people apart, so per-person limits, attribution and removal are impossible. For now, contributing requires a signed-in account. Viewing does not.

## Decision

1. **A second kind of link.** A link targets one event gallery and has a capability: `view` (exists) or `contribute` (new). A link still never targets a workspace, and the Edge Function validates the token on every request. The two links are separate, so sharing one never grants the other.
2. **Contributing requires sign-in.** A person who opens a contribute link goes through the normal flow: choose a look, capture or upload, customize and review. On Export, **Save to [event name]** appears next to Download. If they are not signed in, they sign in with a one-time code (OTP) sent to their email address and return to the same export. The code option is offered to people who arrive through an event link. Other sign-in is unchanged, and existing password and Google accounts still work. Phone codes are deferred because SMS costs money per message and there is no billing yet. This reuses the existing sign-in return and the local draft (ADR 0001 and [Architecture](../ARCHITECTURE.md)); the draft is still never sent to Supabase by signing in itself. Capture, editing and download work without an account.
3. **Participants are not members.** A signed-in contributor is an **event participant**, recorded per event and user. A participant can add photos to that one gallery and see their own uploads. They get no workspace access, cannot see the member list and cannot see other workspace data. This amends ADR 0001 point 3: event contributors sign in, but they are not invited members. Clients who only view a gallery still never sign in.
4. **Opt-in per event.** Contributions are off by default. Owners and admins turn them on for an event, which creates the contribute link and QR code. They can stop it at any time and every copy stops working.
5. **Explicit save.** The Save step tells the person who will see the photo (see 7) and that the host can remove it. Nothing is uploaded automatically.
6. **Moderation.** Photos go live immediately. Each event can switch on **approve first**, which holds uploads until an owner or admin approves them.
7. **Who sees the gallery** is a per-event setting:
   - **Team only** (default). Only members of the workspace see photos.
   - **Participants see their own.** A signed-in participant sees the photos they uploaded.
   - **Anyone with the view link.** The view link shows the whole gallery without sign-in. The settings screen warns: "Anyone with this link can see all photos."
8. **Deleting.** Owners and admins can delete any photo in the gallery. Operators keep today's rule (their own photos only), so they cannot delete participants' uploads. Each event has a setting, **Participants can delete their own photos**, chosen by an owner or admin and editable at any time. When it is off, only owners and admins can delete. A **Report this photo** control flags a photo for the host, who decides. It deletes nothing by itself.
9. **Per-person limits.** Because uploads belong to an account, the server enforces:
   - 10 photos per account per event;
   - an event-wide maximum, set when the event is created and editable afterwards, after which uploads stop. Lowering it below the current count deletes nothing; it only stops new uploads;
   - 25 MB per photo (the existing limit), with only PNG, JPEG and WebP accepted, checked on the server and not by file name;
   - a rate limit per account and per link;
   - an expiry date, set when the event is created and editable afterwards, after which the contribute link stops accepting photos. Viewing is unaffected.
10. **Host controls over people.** Owners and admins can see who uploaded a photo and can **remove a participant**, which blocks that account from the event and, at the host's choice, deletes their photos there.
11. **Account deletion.** Existing behavior is kept: business photos from a deleted uploader pass to the workspace owner (Phase 5). The ADR does not change this; whether that is right for participants is **Open**.
12. **Live slideshow** (a venue screen that shows new photos as they arrive) is a later phase. It reads through the view link or a team session, never the contribute link.
13. **Local-first is unchanged.** Camera, editing and download never depend on the event or on an account. If a save fails, the person keeps the photo and can download it.
14. **How a participant's photo is written.** An Edge Function receives it, not Storage or table policies opened to non-members. The function checks the link, the signed-in session, the participant record and every limit, then stores the photo with the service role under the workspace path (ADR 0001, point 8). Existing Storage and table policies stay as they are. The function holds a privileged key, so it needs deliberate tests of every refusal: wrong link, expired or stopped link, blocked participant, over a limit, wrong file type and a link for a different event.
15. **Where settings live.** There are three places, chosen by who needs to change a value and how often.
    - **Platform safety limits, in environment settings** (Edge Function settings, changed only with a deployment): 10 photos per account per event, 25 MB per photo, accepted image types, 1 photo every 5 seconds per account, 60 uploads a minute per link, and the highest event cap a host may set (500). The repository holds an example file with names only. Real values and secrets are never committed.
    - **Platform defaults, in Ephemora's own settings** (changed by administrators without a deployment, first through the Supabase dashboard and later through an administrator page): the default event cap offered on creation (200), the default expiry offered on creation (7 days after the event date) the maximum business workspaces per approved account (3, see [ADR 0004](0004-approval-gated-business-access.md)), and the photo limit for each business workspace. The interim limit of 500 from ADR 0001 is raised to 2,000 for approved businesses, because one full event of 500 would otherwise use all of it. It stays an interim limit until entitlements (ADR 0001, Phase 9) replace it.
    - **Per event, in the event settings** (changed by owners and admins): contributions on or off, the event cap (up to the highest allowed), the expiry date, participants can delete their own photos, approve first, and who sees the gallery.
16. **One source for the limits.** The upload function reports the active limits, and the screens show those numbers. The frontend does not keep its own copy of them (this avoids the duplication noted as S4 in the [Audit](../AUDIT.md)).

## Consequences

- People must create an account to contribute. That is friction at an event, and the event's QR page should say so in one line. Making sign-up quick (Google login already exists) matters more than before.
- A one-time code proves control of an email address or phone number, not that the person is real. A determined person can still make several accounts, so the event-wide cap and the host's kill switch remain the hard protections.
- Phone codes are sent by SMS, which a provider charges for per message, and there is no billing yet. Email codes cost far less, but events need a proper email-sending service because the default Supabase sender is heavily rate-limited.
- A participant can see who the host is and can be removed by the host, so the host carries responsibility. The Save step and settings screen should say so.
- `owner_id` already records the uploader, so attribution needs no new column. A participant who is not a member writes to one gallery only, through the Edge Function in decision 14.
- Event deletion is already blocked while it holds photos (`55006`), so uploads cannot be orphaned.

## Required before building

- Hosted verification of access policies and share revocation (see [Audit](../AUDIT.md)), plus pgTAP tests for the participant rules and for the upload path. Participant access is a new class of non-member write, so it needs the same scrutiny as the existing policies.
- Participants' uploads count toward the business workspace limit (2,000, decision 15). The database limit currently set at 500 in the Phase 5 migration must change to read the platform setting, with tests.

## Open

- The default of the "participants can delete their own photos" setting. Recommendation: off.
- Whether the host sees participants' names or emails, and what a participant is told about this.
- When to add phone codes, given the SMS cost.
- Permission names: a new `guest_uploads.manage` for the on/off switch, link, moderation and participant removal, versus reusing `galleries.manage` and `events.manage`.
- What happens to participants' uploads and links when an event is archived.
- Retention: whether participants' photos are removed some time after the event unless the host keeps them.
- Whether a person can contribute to a personal-workspace album. Personal workspaces have no events today, so this is out of scope here.
- Whether an event can preselect a template or frame so every photo has the event's look.
