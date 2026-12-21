import { MAX_SAVED_CREATIONS, MAX_SAVED_PNG_BYTES } from '../gallery/galleryApi'
import { SESSION_MAX_AGE_MS } from '../session/sessionSnapshot'

/**
 * Terms of Service and Privacy Policy text.
 *
 * STATUS: DRAFT. Written from what the product actually does, for the owner to review; it has not been reviewed by a
 * lawyer. Anything only the owner can supply is a [BRACKETED PLACEHOLDER]. While any placeholder remains,
 * LEGAL_IS_DRAFT must stay true (a test enforces this) and the pages show a draft notice. To publish: fill every
 * placeholder, have the text reviewed, set LEGAL_IS_DRAFT to false, and change the version dates below. See
 * docs/legal-review.md.
 */
export const LEGAL_IS_DRAFT = true

/** Bump when the text changes in a way people should agree to again. Recorded at sign-up. */
export const TERMS_VERSION = '2026-12-04'
export const PRIVACY_VERSION = '2026-12-21'

/** Everything the owner must supply before the draft can be called final. */
export const PLACEHOLDERS = [
  '[BUSINESS NAME]',
  '[CONTACT EMAIL]',
  '[MINIMUM AGE]',
  '[HOSTING REGION]',
  '[BACKUP RETENTION]',
  '[GOVERNING LAW AND COURT]',
] as const

export interface LegalSection {
  heading: string
  paragraphs: string[]
  bullets?: string[]
}

export interface LegalDocument {
  id: 'terms' | 'privacy'
  title: string
  /** One plain sentence under the title. */
  summary: string
  version: string
  sections: LegalSection[]
}

const megabytes = (bytes: number) => Math.round(bytes / (1024 * 1024))
const days = (ms: number) => Math.round(ms / (24 * 60 * 60 * 1000))
const creations = `${MAX_SAVED_CREATIONS} creations`
const pngLimit = `${megabytes(MAX_SAVED_PNG_BYTES)} MB`
const localDays = `${days(SESSION_MAX_AGE_MS)} days`

export const termsOfService: LegalDocument = {
  id: 'terms',
  title: 'Terms of Service',
  summary: 'The rules for using Ephemora, in plain language.',
  version: TERMS_VERSION,
  sections: [
    {
      heading: 'About these terms',
      paragraphs: [
        'Ephemora is a photo booth that runs in your web browser. It is provided by [BUSINESS NAME] ("we", "us"). By creating an account, or by using features that need one, you agree to these terms and to our Privacy Policy.',
        'You can make and download photos without an account. The rest of these terms matters most once you create an account, save to a gallery or share a link.',
      ],
    },
    {
      heading: 'Your account',
      paragraphs: [
        'You must be at least [MINIMUM AGE] to create an account. Give us accurate details and keep your password to yourself. You are responsible for what happens under your account, so tell us at [CONTACT EMAIL] if you think someone else has got in.',
      ],
    },
    {
      heading: 'Photos stay on your device unless you choose otherwise',
      paragraphs: [
        'Taking, uploading, editing and downloading photos all happen in your browser. Your photos and short clips are not sent to us unless you choose Save to gallery, Save to event, or share something.',
        `While you work, a copy of your current session is kept in your browser's own storage so that a refresh does not lose it. It stays on your device, and is deleted after ${localDays}, when you press Start over, or when you press Clear saved photos.`,
      ],
    },
    {
      heading: 'Your content',
      paragraphs: [
        'Your photos are yours. You give us permission only to store, process and show your content as needed to run the features you choose, for example keeping a saved image in your gallery or showing it on a share page you created.',
        'Only add content you have the right to use. Do not add content that is unlawful, that infringes someone else\'s rights, or that shows other people in a way they would not expect or have not agreed to.',
      ],
    },
    {
      heading: 'Galleries, sharing and limits',
      paragraphs: [
        'A personal gallery is private to you by default. You can organise saved images into folders and share an image or a folder with a view-only link. Anyone who has a link can open it without signing in, so share links only with people you trust. You can stop sharing at any time, and the link then stops working. A folder link shows the folder\'s current contents, including images you add later.',
        `Limits keep the service fair and may change: a personal gallery holds up to ${creations}, each saved image can be up to ${pngLimit}, and custom backgrounds and stickers are limited in size and number. The app shows the limits before you save.`,
      ],
    },
    {
      heading: 'Business workspaces',
      paragraphs: [
        'If you create or join a business workspace, its owner and administrators control that workspace\'s members, events, galleries, branding and custom domains, and can see what is saved to it.',
        'If you photograph other people for a business or event, you are responsible for having their permission and for how the photos are used and shared.',
      ],
    },
    {
      heading: 'Acceptable use',
      paragraphs: ['Please do not:'],
      bullets: [
        'break the law or use Ephemora to harm, harass or deceive anyone',
        'try to get around limits, security or access rules, or access other people\'s content',
        'disrupt the service, or use automated tools to collect content or accounts',
        'copy, resell or reverse-engineer the service, except where the law allows it',
      ],
    },
    {
      heading: 'Ending your account',
      paragraphs: [
        'You can delete your account at any time from the settings in My gallery. Deleting it removes your saved images, folders, custom assets and share links, and then the account itself. This cannot be undone. Deleting one saved image removes its stored files and turns off its share link; deleting a folder keeps its images.',
        'We may suspend or close an account that breaks these terms or puts the service or others at risk, and we will say why where we can.',
      ],
    },
    {
      heading: 'Changes to the service and these terms',
      paragraphs: [
        'We may add, change or remove features and limits. We may update these terms; each version has a date, and we record the version you agreed to when you sign up. We will tell you about material changes in the app before they apply.',
      ],
    },
    {
      heading: 'No guarantees, and limits on our liability',
      paragraphs: [
        'Ephemora is provided "as is" and "as available". We work to keep it reliable but cannot promise it will always work without interruption or error, so keep a download of anything you cannot afford to lose.',
        'To the extent the law allows, we are not liable for indirect or consequential loss, and our total liability for any claim is limited to the amount you paid us for the service in the 12 months before the claim (which is nothing if the service was free to you). Nothing in these terms limits liability that cannot be limited by law, including for death or personal injury caused by negligence, or for fraud.',
      ],
    },
    {
      heading: 'Governing law and contact',
      paragraphs: [
        'These terms are governed by the law of [GOVERNING LAW AND COURT], and disputes go to its courts, unless the law where you live gives you the right to use your own courts.',
        'Questions about these terms: [CONTACT EMAIL].',
      ],
    },
  ],
}

export const privacyPolicy: LegalDocument = {
  id: 'privacy',
  title: 'Privacy Policy',
  summary: 'What Ephemora keeps, where it keeps it, and how you can delete it.',
  version: PRIVACY_VERSION,
  sections: [
    {
      heading: 'In short',
      paragraphs: [],
      bullets: [
        'Your photos stay in your browser unless you choose Save to gallery, Save to event, or share.',
        `A copy of your current session is kept in your browser for up to ${localDays} so a refresh does not lose it. You can delete it any time.`,
        'We do not run ads and we do not use analytics or tracking tools.',
        'If you create an account, we store the details you give us and the images you choose to save.',
        'You can delete saved images, or your whole account, whenever you like.',
      ],
    },
    {
      heading: 'Who we are',
      paragraphs: ['Ephemora is provided by [BUSINESS NAME]. You can contact us about privacy at [CONTACT EMAIL].'],
    },
    {
      heading: 'What stays on your device',
      paragraphs: [
        'Photos you take or upload, their short capture clips, and your edits are processed in your browser. If you use the camera, your browser asks for permission first, and the camera picture is not sent anywhere.',
        `Your browser's own storage on your device holds: a copy of your current session (up to ${localDays}); your light or dark theme choice; the business workspace you last used; your sign-in session if you have an account; a remembered invitation or an in-progress sign-in while you are being redirected. These are not advertising or tracking cookies, and you can clear them from your browser settings or with Start over and Clear saved photos.`,
      ],
    },
    {
      heading: 'What we keep if you create an account',
      paragraphs: [
        'Your first name, last name, username and email address, your password (kept by our authentication provider in protected form, not readable by us), and a record of the version of the terms you agreed to and when. If you sign in with Google, we receive the name and email address Google shares with us.',
      ],
    },
    {
      heading: 'What we keep if you save to a gallery',
      paragraphs: [
        'The finished image and a small preview of it, its title and template, which folder it is in, the settings of any share link, and any custom backgrounds or stickers you upload. Saved images are private to you unless you share them.',
        'We keep saved content until you delete it. Deleting an image removes its stored files and turns off its share link. Deleting a folder keeps its images. Deleting your account removes your images, folders, custom assets and share links, and then the account. Deleted data may remain in our backups for [BACKUP RETENTION].',
      ],
    },
    {
      heading: 'Sharing',
      paragraphs: [
        'A share link is a view-only address for one image or one folder. Anyone with the link can open it without signing in, so treat it like a private address. Stop sharing and it no longer works.',
      ],
    },
    {
      heading: 'Business workspaces and events',
      paragraphs: [
        'Photos saved to a business workspace or event belong to that workspace, and its owner and administrators can see them. Client pages show a workspace\'s own name, logo and colour if it has set them. Businesses are responsible for the permission of the people they photograph.',
      ],
    },
    {
      heading: 'Who handles the data',
      paragraphs: [
        'We use Supabase to provide sign-in, the database and private file storage for saved images, hosted in [HOSTING REGION]. If you choose Sign in with Google, Google handles that sign-in under its own policy. We do not sell your data and we do not share it for advertising.',
        'Most typefaces in the editor come from Google Fonts. When the font list opens, or you choose one of those fonts, your browser downloads it from Google, which receives your IP address and browser details as part of that request, under Google\'s own policy. Your photos, captions and text are never sent to Google; the font is applied on your device.',
      ],
    },
    {
      heading: 'Your choices and rights',
      paragraphs: [
        'You can download your images at any time, delete any saved image, delete your account from the settings in My gallery, clear the copy kept in your browser, and withdraw camera permission in your browser settings.',
        'Depending on where you live, you may also have the right to ask for a copy of your data, to correct it, or to object to how it is used. Ask us at [CONTACT EMAIL].',
      ],
    },
    {
      heading: 'Children',
      paragraphs: ['Ephemora is not for people under [MINIMUM AGE]. If you think a child has given us personal data, tell us and we will delete it.'],
    },
    {
      heading: 'Security',
      paragraphs: [
        'Connections to Ephemora are encrypted, saved images sit in private storage with access rules so only their owner (and, for shared items, people with the link) can open them, and share links are checked on every request. No online service is perfectly secure, so keep your password private.',
      ],
    },
    {
      heading: 'Changes',
      paragraphs: ['We may update this policy. Each version has a date, and we will tell you in the app about changes that matter.'],
    },
  ],
}

export const legalDocuments: Record<'terms' | 'privacy', LegalDocument> = { terms: termsOfService, privacy: privacyPolicy }

/** What is recorded in the new account's profile when it agrees to both documents. */
export const acceptanceRecord = (now: Date) => ({
  terms_version: TERMS_VERSION,
  privacy_version: PRIVACY_VERSION,
  terms_accepted_at: now.toISOString(),
})

/** Every bracketed placeholder still present in the text, without duplicates. */
export const remainingPlaceholders = () => {
  const text = Object.values(legalDocuments).flatMap((doc) => doc.sections.flatMap((s) => [...s.paragraphs, ...(s.bullets ?? [])])).join('\n')
  return [...new Set(text.match(/\[[A-Z][A-Z ]+\]/g) ?? [])]
}
