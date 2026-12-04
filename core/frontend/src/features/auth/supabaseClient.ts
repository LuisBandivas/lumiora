import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js'
import { createAuthFetch, type RefreshResult } from './authFetch'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey)

function createSupabase() {
  // The client needs the wrapper and the wrapper needs the client, so the wrapper is filled in right after.
  let authFetch: typeof fetch = (input, init) => fetch(input, init)
  const client = createClient(supabaseUrl, supabasePublishableKey, {
    // Session handling, spelled out so a library default change cannot silently alter it: keep the session in this
    // browser, refresh the token before it expires, and pick up a session returned by a sign-in redirect.
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    global: { fetch: (input, init) => authFetch(input, init) },
  })

  // Several requests can fail at once; they share one refresh.
  let inFlight: Promise<RefreshResult> | null = null
  const refresh = () => (inFlight ??= client.auth.refreshSession().then(
    ({ data, error }): RefreshResult => {
      // A network or server hiccup is not the end of the session; only a refused refresh is.
      if (error) return isAuthRetryableFetchError(error) ? { status: 'offline' } : { status: 'expired' }
      return data.session ? { status: 'ok', token: data.session.access_token } : { status: 'expired' }
    },
    (): RefreshResult => ({ status: 'offline' }),
  ).finally(() => { inFlight = null }))

  authFetch = createAuthFetch({
    baseFetch: (input, init) => fetch(input, init),
    currentToken: async () => (await client.auth.getSession()).data.session?.access_token ?? null,
    refresh,
    // A local sign-out clears this browser's session without calling the server; the app then shows why.
    onExpired: () => { void client.auth.signOut({ scope: 'local' }) },
  })
  return client
}

export const supabase = isSupabaseConfigured ? createSupabase() : null
