// The event a person is adding photos to is remembered for this browser tab only, so a sign-in redirect (for example
// Google) or a refresh does not lose it. Making a photo never needs it; only the "Save to the event" card on Export does.
const KEY = 'ephemora.pendingContribution'
const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isContributeToken = (value: string) => TOKEN_PATTERN.test(value)

export function rememberContribution(token: string) {
  try { window.sessionStorage.setItem(KEY, token) } catch { /* storage unavailable: the link still works until the page is closed */ }
}

export function pendingContribution(): string | null {
  try {
    const token = window.sessionStorage.getItem(KEY)
    return token && TOKEN_PATTERN.test(token) ? token : null
  } catch { return null }
}

export function forgetContribution() {
  try { window.sessionStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}

/** The token in a /contribute/<token> address, or null when the address is not one. */
export function tokenFromContributePath(path: string): string | null {
  const match = /^\/contribute\/([^/?#]+)\/?$/.exec(path)
  return match && TOKEN_PATTERN.test(match[1]) ? match[1] : null
}
