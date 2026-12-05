import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from './supabaseClient'
import { AuthContext, type AuthContextValue } from './authContext'
import { SESSION_ENDED_MESSAGE, consumeExpectedSignOut, expectSignOut } from './sessionEvents'

function requireClient() {
  if (!supabase) throw new Error('Authentication is not configured. Add the Supabase URL and publishable key to core/frontend/.env.local.')
  return supabase
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)
  // Whether someone was signed in, so a sign-out is only explained when it took a session away.
  const signedInRef = useRef(false)

  useEffect(() => {
    if (!supabase) return

    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (active) {
        if (event === 'SIGNED_OUT') {
          if (signedInRef.current && !consumeExpectedSignOut()) setSessionNotice(SESSION_ENDED_MESSAGE)
        } else if (session) {
          setSessionNotice(null)
        }
        signedInRef.current = Boolean(session)
        setUser(session?.user ?? null)
        setLoading(false)
      }
    })

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) console.error('Unable to restore the Supabase session.', error)
      signedInRef.current = Boolean(data.session)
      setUser(data.session?.user ?? null)
      setLoading(false)
    }).catch((error: unknown) => {
      if (!active) return
      console.error('Unable to restore the Supabase session.', error)
      setLoading(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    user,
    loading,
    configured: isSupabaseConfigured,
    async signInWithGoogle() {
      const client = requireClient()
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/login` },
      })
      if (error) throw error
    },
    async signInWithPassword(email, password) {
      const { error } = await requireClient().auth.signInWithPassword({ email, password })
      if (error) throw error
    },
    async sendEmailCode(email, acceptance) {
      const { error } = await requireClient().auth.signInWithOtp({ email, options: { shouldCreateUser: true, data: { ...acceptance } } })
      if (error) throw error
    },
    async verifyEmailCode(email, code) {
      const { error } = await requireClient().auth.verifyOtp({ email, token: code, type: 'email' })
      if (error) throw error
    },
    async signUp({ email, password, firstName, lastName, username, acceptance }) {
      const { data, error } = await requireClient().auth.signUp({
        email,
        password,
        options: {
          data: { first_name: firstName, last_name: lastName, username, ...acceptance },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      })
      if (error) throw error
      return Boolean(data.session)
    },
    async signOut() {
      expectSignOut()
      const { error } = await requireClient().auth.signOut()
      if (error) throw error
    },
    sessionNotice,
    dismissSessionNotice: () => setSessionNotice(null),
  }), [user, loading, sessionNotice])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
