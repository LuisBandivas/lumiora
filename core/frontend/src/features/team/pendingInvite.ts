// An invitation token survives a sign-in redirect (for example Google) in sessionStorage, so the person
// lands back on the invitation instead of losing it. It is cleared once accepted or dismissed.
const KEY = 'ephemora.pendingInvite'
export const INVITE_TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function rememberInvite(token: string) {
  try { window.sessionStorage.setItem(KEY, token) } catch { /* storage unavailable: the link still works while signed in */ }
}
export function pendingInvite(): string | null {
  try {
    const token = window.sessionStorage.getItem(KEY)
    return token && INVITE_TOKEN_PATTERN.test(token) ? token : null
  } catch { return null }
}
export function forgetInvite() {
  try { window.sessionStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}
