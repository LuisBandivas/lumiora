import { createContext, useContext } from 'react'
import type { User } from '@supabase/supabase-js'

export interface AuthContextValue {
  user: User | null
  loading: boolean
  configured: boolean
  /** Set when the person was signed out without asking (an ended or revoked session); null otherwise. */
  sessionNotice: string | null
  dismissSessionNotice: () => void
  signInWithGoogle: () => Promise<void>
  signInWithPassword: (email: string, password: string) => Promise<void>
  /** `acceptance` is the Terms and Privacy versions agreed to and when; it is stored in the new account's profile. */
  signUp: (details: { email: string; password: string; firstName: string; lastName: string; username: string; acceptance: Record<string, string> }) => Promise<boolean>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
