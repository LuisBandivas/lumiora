import { useEffect, useRef, useState, type FormEvent } from 'react'
import { LuX } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BrandMark } from '../../app/layouts/BrandMark'
import { useAuth } from './authContext'
import { EmailCodeForm } from './EmailCodeForm'
import { clearPendingExport } from '../gallery/pendingExport'
import { acceptanceRecord } from '../legal/legalContent'

interface Props {
  mode: 'login' | 'signup'
  onClose: () => void
  onSwitchMode: (mode: 'login' | 'signup') => void
  beforeRedirect?: () => Promise<void>
  /** Offers sign-in with an emailed code. Meant for people who arrive through an event link (ADR 0003); off otherwise. */
  offerEmailCode?: boolean
}

export function LoginScreen({ mode, onClose, onSwitchMode, beforeRedirect, offerEmailCode = false }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [notice, setNotice] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    const authError = params.get('error_description') ?? params.get('error')
    if (authError) window.history.replaceState({}, document.title, window.location.pathname)
    return authError ?? ''
  })
  const [busy, setBusy] = useState(false)
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null)
  const [codeMode, setCodeMode] = useState(false)
  const isSignup = mode === 'signup'
  const { user, loading, configured, signInWithGoogle, signInWithPassword, signUp } = useAuth()

  useEffect(() => {
    if (!configured) return
    const controller = new AbortController()
    void fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error('Could not check sign-in providers')
      return response.json() as Promise<{ external?: { google?: boolean } }>
    }).then((settings) => setGoogleEnabled(settings.external?.google === true))
      .catch(() => { if (!controller.signal.aborted) setGoogleEnabled(false) })
    return () => controller.abort()
  }, [configured])

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [])

  useEffect(() => {
    if (user) onClose()
  }, [user, onClose])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setBusy(true)
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '').trim()
    const password = String(fields.get('password') ?? '')

    try {
      if (isSignup) {
        // The checkbox is also `required` in the form; this is the backstop, and nothing is sent without it.
        if (fields.get('acceptTerms') !== 'on') {
          setNotice('Please agree to the Terms of Service and Privacy Policy to create an account.')
          return
        }
        await beforeRedirect?.()
        const hasSession = await signUp({
          email,
          password,
          firstName: String(fields.get('firstName') ?? '').trim(),
          lastName: String(fields.get('lastName') ?? '').trim(),
          username: String(fields.get('username') ?? '').trim(),
          acceptance: acceptanceRecord(new Date()),
        })
        if (hasSession) { await clearPendingExport(); onClose() }
        else setNotice('Check your email for a confirmation link to finish creating your account.')
      } else {
        await signInWithPassword(email, password)
        onClose()
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Authentication failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function continueWithGoogle() {
    setNotice('')
    setBusy(true)
    try {
      await beforeRedirect?.()
      await signInWithGoogle()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Google sign-in failed. Please try again.')
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="login-title"
      className="auth-dialog"
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section aria-labelledby="login-title" className="auth-dialog-card">
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close sign-in dialog" className="absolute top-3 right-3"><LuX aria-hidden="true" className="size-5" /></Button>
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandMark />
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.22em] text-muted-foreground">Moments, kept close</p>
          <h1 id="login-title" className="mt-3 text-4xl">{isSignup ? 'Create your account' : 'Welcome back'}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{isSignup ? 'Create an account to get started.' : 'Sign in to continue to your photo album.'}</p>
        </div>

        {googleEnabled && <>
          <Button variant="secondary" size="lg" disabled={loading || busy} onClick={() => void continueWithGoogle()} className="w-full">
            <span aria-hidden="true" className="grid size-5 place-items-center rounded border border-line text-xs font-semibold text-muted-foreground">G</span>
            Continue with Google
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            By continuing with Google you agree to the{' '}
            <a href="/terms" target="_blank" rel="noopener" className="underline underline-offset-4">Terms of Service</a> and{' '}
            <a href="/privacy" target="_blank" rel="noopener" className="underline underline-offset-4">Privacy Policy</a>.
          </p>
          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-line" />or use email<span className="h-px flex-1 bg-line" /></div>
        </>}
        {configured && googleEnabled === false && <p className="mb-5 rounded-xl bg-secondary px-4 py-3 text-center text-sm text-muted-foreground">Google sign-in is not enabled for this environment. Use email and password here.</p>}

        {offerEmailCode && codeMode ? <EmailCodeForm onBack={() => setCodeMode(false)} /> : <>
        <form onSubmit={submit} className="space-y-4">
          {isSignup && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium" htmlFor="first-name">First Name
              <Input id="first-name" name="firstName" type="text" autoComplete="given-name" required className="mt-2 h-12 font-normal sm:h-12" />
            </label>
            <label className="block text-sm font-medium" htmlFor="last-name">Last Name
              <Input id="last-name" name="lastName" type="text" autoComplete="family-name" required className="mt-2 h-12 font-normal sm:h-12" />
            </label>
          </div>}
          {isSignup && <label className="block text-sm font-medium" htmlFor="username">Username
            <Input id="username" name="username" type="text" autoComplete="username" required className="mt-2 h-12 font-normal sm:h-12" />
          </label>}
          <label className="block text-sm font-medium" htmlFor="email">Email address
            <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" className="mt-2 h-12 font-normal sm:h-12" />
          </label>
          <label className="block text-sm font-medium" htmlFor="password">Password
            <Input id="password" name="password" type="password" autoComplete={isSignup ? 'new-password' : 'current-password'} minLength={isSignup ? 8 : undefined} required placeholder={isSignup ? 'Create a password (8+ characters)' : 'Enter your password'} className="mt-2 h-12 font-normal sm:h-12" />
          </label>
          {isSignup && (
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-muted-foreground">
              <input type="checkbox" name="acceptTerms" required className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary" />
              <span>
                I agree to the{' '}
                <a href="/terms" target="_blank" rel="noopener" className="font-medium text-primary underline underline-offset-4">Terms of Service</a>
                {' '}and the{' '}
                <a href="/privacy" target="_blank" rel="noopener" className="font-medium text-primary underline underline-offset-4">Privacy Policy</a>
                <span className="sr-only"> (both open in a new tab)</span>.
              </span>
            </label>
          )}
          <Button type="submit" size="lg" disabled={!configured || loading || busy} className="w-full">{busy ? 'Please wait...' : isSignup ? 'Create account' : 'Sign in'}</Button>
        </form>
        {offerEmailCode && <p className="mt-4 text-center text-sm"><Button type="button" variant="link" onClick={() => { setNotice(''); setCodeMode(true) }} className="h-auto p-0">Email me a sign-in code instead</Button></p>}
        </>}

        {!configured && <p role="status" className="mt-4 rounded-xl bg-secondary px-4 py-3 text-center text-sm text-muted-foreground">Authentication needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in core/frontend/.env.local. Restart the frontend after adding them.</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-secondary px-4 py-3 text-center text-sm text-muted-foreground">{notice}</p>}
        <p className="mt-6 text-center text-sm text-muted-foreground">{isSignup ? 'Already have an account?' : 'New here?'} <button type="button" onClick={() => onSwitchMode(isSignup ? 'login' : 'signup')} className="cursor-pointer font-medium text-primary underline underline-offset-4">{isSignup ? 'Sign in' : 'Create an account'}</button></p>
        <p className="mt-6 text-center text-xs leading-5 text-muted-foreground">Your photos stay in this browser during creation.</p>
      </section>
    </dialog>
  )
}
