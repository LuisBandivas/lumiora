/**
 * Wraps the Supabase client's network calls so an expired sign-in is handled in one place instead of every screen.
 *
 * The client already refreshes the access token before it expires. This covers the cases it cannot: a laptop that
 * slept past expiry, or a session that was revoked. When a signed-in request comes back 401 the wrapper:
 *   1. gets a fresh token (or notices another request already did) and retries the request once;
 *   2. if the session cannot be refreshed because it is genuinely over, reports it as expired so the app signs the
 *      person out and says so;
 *   3. if the refresh failed only because the network is down, leaves things alone: being offline is not being
 *      signed out.
 */
export type RefreshResult = { status: 'ok'; token: string } | { status: 'expired' } | { status: 'offline' }

export interface AuthFetchDeps {
  baseFetch: typeof fetch
  /** The signed-in session's access token, or null when nobody is signed in. */
  currentToken: () => Promise<string | null>
  refresh: () => Promise<RefreshResult>
  onExpired: () => void
}

const isUrl = (input: RequestInfo | URL): input is string | URL => typeof input === 'string' || input instanceof URL

export function createAuthFetch({ baseFetch, currentToken, refresh, onExpired }: AuthFetchDeps): typeof fetch {
  return async (input, init) => {
    const response = await baseFetch(input, init)
    // Only a plain 401 on an app request while signed in can mean "your session is over". Sign-in and refresh calls
    // themselves go to /auth/v1/ and must never recurse into this.
    if (response.status !== 401 || !isUrl(input) || String(input).includes('/auth/v1/')) return response

    const current = await currentToken()
    if (!current) return response

    const sent = new Headers(init?.headers).get('Authorization')
    // Another request may already have refreshed the token while this one was in flight.
    let token: string
    if (sent !== `Bearer ${current}`) {
      token = current
    } else {
      const result = await refresh()
      if (result.status === 'expired') {
        onExpired()
        return response
      }
      if (result.status === 'offline') return response
      token = result.token
    }

    // A streamed upload body can only be sent once; the next attempt will use the fresh token.
    if (typeof ReadableStream !== 'undefined' && init?.body instanceof ReadableStream) return response

    const headers = new Headers(init?.headers)
    headers.set('Authorization', `Bearer ${token}`)
    const retry = await baseFetch(input, { ...init, headers })
    if (retry.status === 401) onExpired()
    return retry
  }
}
