// The duet a person is completing is remembered for this browser tab only, so a sign-in redirect (for example Google)
// or a refresh does not lose it. It is the same pattern as pendingContribution and pendingInvite.
const KEY = 'ephemora.pendingDuet'
const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function rememberDuet(token: string) {
  try { window.sessionStorage.setItem(KEY, token) } catch { /* storage unavailable: the link still works until the page is closed */ }
}

export function pendingDuet(): string | null {
  try {
    const token = window.sessionStorage.getItem(KEY)
    return token && TOKEN_PATTERN.test(token) ? token : null
  } catch { return null }
}

export function forgetDuet() {
  try { window.sessionStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}

// Separate from the link above: this is the frame the person is filling the second half of, for the whole journey. It
// keeps the first person's half locked after a refresh, and is forgotten when the frame is completed or abandoned.
const JOIN_KEY = 'ephemora.joiningDuet'

export function rememberJoin(token: string) {
  try { window.sessionStorage.setItem(JOIN_KEY, token) } catch { /* storage unavailable: the journey still works until the page is closed */ }
}

export function joiningDuet(): string | null {
  try {
    const token = window.sessionStorage.getItem(JOIN_KEY)
    return token && TOKEN_PATTERN.test(token) ? token : null
  } catch { return null }
}

export function forgetJoin() {
  try { window.sessionStorage.removeItem(JOIN_KEY) } catch { /* nothing to clear */ }
}

/** The token in a /duet/<token> address, or null when the address is not one. */
export function tokenFromDuetPath(path: string): string | null {
  const match = /^\/duet\/([^/?#]+)\/?$/.exec(path)
  return match && TOKEN_PATTERN.test(match[1]) ? match[1] : null
}
