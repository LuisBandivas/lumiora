# Terms and Privacy: review checklist

**Status: draft written 2026-12-04, not reviewed by a lawyer.** The Terms of Service and Privacy Policy pages exist and work, but their text is a draft. This page lists what the owner must supply, which statements to confirm, and how to publish them. It is not legal advice.

## Where things are

| What | Where |
| --- | --- |
| The text (single source for both pages) | `core/frontend/src/features/legal/legalContent.ts` |
| The pages | `/terms` and `/privacy` (`app/pages/LegalPage.tsx`) |
| Footer links | `app/layouts/AppFooter.tsx` |
| Sign-up agreement | Required checkbox in `features/auth/LoginScreen.tsx` |
| Where acceptance is recorded | The new account's profile (Supabase Auth user metadata): `terms_version`, `privacy_version`, `terms_accepted_at`. No database migration was needed. |

## What only the owner can fill in

Each appears in the text in square brackets. The draft notice on both pages lists any that remain.

| Placeholder | What to put |
| --- | --- |
| `[BUSINESS NAME]` | The legal name of whoever provides Ephemora |
| `[CONTACT EMAIL]` | A monitored address for privacy and account questions |
| `[MINIMUM AGE]` | The youngest age allowed to create an account (a legal question: 13 and 16 are common thresholds, depending on where you operate) |
| `[HOSTING REGION]` | The region of the Supabase project (shown in its settings) |
| `[BACKUP RETENTION]` | How long deleted data can remain in backups (see the Supabase plan) |
| `[GOVERNING LAW AND COURT]` | The law and courts that govern disputes |

## Statements to confirm are true

The draft says these things, written from the code and docs. Confirm each before publishing.

| Statement | Basis | Confirm |
| --- | --- | --- |
| Photos and clips stay in the browser unless the person saves or shares | Architecture; no upload code outside Save to gallery / event | Holds today |
| A copy of the session is kept in the browser for 7 days, deletable | Session persistence (2026-12-04) | The 7 days is a default the owner can change (`SESSION_MAX_AGE_MS`) |
| No ads, analytics or tracking tools | No such scripts in the app or `index.html` | Re-check before adding any analytics |
| Nothing is sold or shared for advertising | Policy intent | Owner's commitment |
| Limits: 25 creations, 25 MB each, custom assets 5 MB / 4096 px | Constants in code (the text reads them) | Update if limits change |
| Deleting an account removes images, folders, custom assets, share links, then the account | Account deletion function and docs | Verified on hosted? See below |
| Saved images are in private storage; share links checked on every request | Backend design | Verified on hosted? See below |
| Connections are encrypted | Needs https in deployment | Confirm the production URL uses https |
| "We will tell you in the app about material changes" | A commitment in the text | Only keep it if the owner will do it (there is no re-acceptance flow yet) |
| Supabase handles sign-in, database and storage; Google handles Google sign-in | Architecture | Add any other service you adopt |
| Fonts beyond the four bundled ones come from Google Fonts | Since 2026-12-21 the font picker and chosen fonts load from fonts.googleapis.com / fonts.gstatic.com, which sends the visitor's IP address and browser details to Google (no photos or text) | Named in the privacy draft under "Who handles the data" (2026-12-21); self-host the families instead if that is not acceptable where you operate |

## Known gaps the draft does not cover

- **Google sign-in does not record acceptance.** A person who signs up through Google sees the agreement note but nothing is stored. Recording it needs a first-sign-in step.
- **Accounts created before this change have no acceptance record**, and there is no flow that asks existing users to accept, or to accept again when a version changes.
- **Data-protection specifics** such as lawful bases, a named data protection contact, international transfers and cookie consent rules differ by country and are not drafted. The app sets no tracking cookies, but a lawyer should say whether a notice is needed where you operate.
- **Business workspaces** get a short section only. A photobooth business photographing guests may need its own template for event and guest consent.
- **Payments, refunds and plans** are not covered because they do not exist yet.

## To publish

1. Fill every placeholder in `legalContent.ts`.
2. Have the text reviewed, and edit it.
3. Set `LEGAL_IS_DRAFT` to `false`. A test fails if you do this while a placeholder remains.
4. Change `TERMS_VERSION` and `PRIVACY_VERSION` to the publication date, so the recorded versions say which text people agreed to.
5. Decide how existing accounts accept the final text.
