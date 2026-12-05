import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from './authContext'
import { acceptanceRecord } from '../legal/legalContent'
import {
  CODE_LENGTH, CODE_VALID_MINUTES, RESEND_SECONDS, cleanCode, codeErrorMessage, isCodeComplete, isPlausibleEmail, secondsLeft, sendErrorMessage,
} from './emailCode'

/**
 * Sign in with a one-time code sent by email. Two steps: ask for the address, then enter the code. Signing in closes the
 * dialog (the parent watches the session), so a person who started on the Export screen is still on it afterwards and
 * nothing has to be saved and restored, unlike a redirect sign-in.
 */
export function EmailCodeForm({ onBack }: { onBack: () => void }) {
  const { sendEmailCode, verifyEmailCode } = useAuth()
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resendAt, setResendAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  // Ticks once a second while waiting to resend, so the button shows the countdown.
  useEffect(() => {
    if (step !== 'code') return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [step])

  const wait = secondsLeft(resendAt, now)

  async function send(event?: FormEvent) {
    event?.preventDefault()
    if (!isPlausibleEmail(email)) { setError('Enter a valid email address.'); return }
    setBusy(true)
    setError('')
    try {
      await sendEmailCode(email.trim(), acceptanceRecord(new Date()))
      const sentAt = Date.now()
      setNow(sentAt)
      setResendAt(sentAt + RESEND_SECONDS * 1000)
      setCode('')
      setStep('code')
    } catch (reason) {
      setError(sendErrorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (!isCodeComplete(code)) { setError(`Enter the ${CODE_LENGTH}-digit code from the email.`); return }
    setBusy(true)
    setError('')
    try {
      await verifyEmailCode(email.trim(), code)
    } catch (reason) {
      setError(codeErrorMessage(reason))
      setBusy(false)
    }
  }

  return (
    <div>
      {step === 'email' ? (
        <form onSubmit={(event) => void send(event)} className="space-y-4" noValidate>
          <label className="block text-sm font-medium" htmlFor="code-email">Email address
            <Input id="code-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="mt-2 h-12 font-normal sm:h-12" />
          </label>
          <p className="text-xs text-muted-foreground">
            We will email you a code. New here? It also creates your account, and by continuing you agree to the{' '}
            <a href="/terms" target="_blank" rel="noopener" className="underline underline-offset-4">Terms of Service</a> and{' '}
            <a href="/privacy" target="_blank" rel="noopener" className="underline underline-offset-4">Privacy Policy</a>.
          </p>
          <Button type="submit" size="lg" disabled={busy} className="w-full">{busy ? 'Sending…' : 'Email me a code'}</Button>
        </form>
      ) : (
        <form onSubmit={(event) => void verify(event)} className="space-y-4" noValidate>
          <p role="status" className="text-sm text-muted-foreground">We sent a {CODE_LENGTH}-digit code to <strong className="text-foreground">{email.trim()}</strong>. It works for {CODE_VALID_MINUTES} minutes. Check your spam folder if it does not arrive.</p>
          <label className="block text-sm font-medium" htmlFor="code-value">Sign-in code
            <Input id="code-value" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(cleanCode(event.target.value))} placeholder="123456" className="mt-2 h-12 font-normal tracking-[0.4em] sm:h-12" />
          </label>
          <Button type="submit" size="lg" disabled={busy} className="w-full">{busy ? 'Checking…' : 'Verify and continue'}</Button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="link" disabled={busy || wait > 0} onClick={() => void send()} className="h-auto p-0">
              {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
            </Button>
            <Button type="button" variant="link" disabled={busy} onClick={() => { setStep('email'); setError(''); setCode('') }} className="h-auto p-0">Use a different email</Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-4 rounded-xl bg-secondary px-4 py-3 text-center text-sm text-muted-foreground">{error}</p>}
      <p className="mt-5 text-center text-sm"><Button type="button" variant="link" onClick={onBack} className="h-auto p-0">Back to sign in with a password</Button></p>
    </div>
  )
}
