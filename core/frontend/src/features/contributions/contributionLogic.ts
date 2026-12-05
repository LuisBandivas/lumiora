export type Visibility = 'team' | 'own' | 'link'

/** The highest event photo limit the screen offers. The server applies its own ceiling as well. */
export const EVENT_CAP_MAX = 500

export const VISIBILITY_CHOICES: { id: Visibility; label: string; help: string }[] = [
  { id: 'team', label: 'Only my team', help: 'Guests add photos but do not see the gallery. Your team sees everything.' },
  { id: 'own', label: 'Guests see their own', help: 'Each guest sees only the photos they added.' },
  { id: 'link', label: 'Anyone with the client link', help: 'Anyone with the client link sees every photo in the event.' },
]

/** The address guests open. The route that answers it belongs to the participant screens. */
export const contributeUrl = (token: string, origin: string) => `${origin}/contribute/${token}`

/**
 * An expiry is stored as a moment; the screen shows and edits a day. Photos can be added until the end of that day (UTC),
 * which is also how the database computes its default, so the two always agree.
 */
export function expiryToDate(expiresAt: string): string {
  return new Date(new Date(expiresAt).getTime() - 1).toISOString().slice(0, 10)
}

export function dateToExpiry(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return null
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1)).toISOString()
}

/** Blank means "use the default". A number must be a whole number from 1 to the screen's maximum. */
export function parseCap(value: string): { ok: true; cap: number | null } | { ok: false } {
  const text = value.trim()
  if (text === '') return { ok: true, cap: null }
  if (!/^\d+$/.test(text)) return { ok: false }
  const cap = Number(text)
  return cap >= 1 && cap <= EVENT_CAP_MAX ? { ok: true, cap } : { ok: false }
}

export const megabytes = (bytes: number) => Math.round(bytes / 1048576)

/** The line shown for who can see photos, so the setting is never a guess. */
export const visibilityHelp = (visibility: Visibility) => VISIBILITY_CHOICES.find((choice) => choice.id === visibility)?.help ?? ''
