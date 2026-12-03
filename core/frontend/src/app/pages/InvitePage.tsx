import { useEffect, useState } from 'react'
import { useAuth } from '../../features/auth/authContext'
import { forgetInvite, INVITE_TOKEN_PATTERN, rememberInvite } from '../../features/team/pendingInvite'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import { acceptInvitation } from '../../platform/workspaces/workspacesApi'
import { Button } from '@/components/ui/button'

interface Props {
  token: string
  onLogin: () => void
  onSignup: () => void
  onAccepted: () => void
}

export function InvitePage({ token, onLogin, onSignup, onAccepted }: Props) {
  const { user, loading } = useAuth()
  const { refresh, setCurrent } = useWorkspaces()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valid = INVITE_TOKEN_PATTERN.test(token)

  // Kept across a sign-in redirect (the page unloads, so cleanup does not run). Leaving this page inside the app forgets it.
  useEffect(() => {
    if (!valid) return
    rememberInvite(token)
    return forgetInvite
  }, [token, valid])

  async function accept() {
    setBusy(true)
    setError('')
    try {
      const workspaceId = await acceptInvitation(token)
      forgetInvite()
      setCurrent(workspaceId)
      await refresh()
      onAccepted()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Something went wrong. Please try again.')
      setBusy(false)
    }
  }

  return (
    <section className="gallery-page flex flex-1 flex-col px-4 py-12" aria-labelledby="invite-title">
      <div className="mx-auto w-full max-w-lg text-center">
        <p className="text-xs font-semibold uppercase tracking-[.22em] text-primary">Business workspace</p>
        <h1 id="invite-title" className="mt-3 text-4xl">You have been invited</h1>
        {!valid ? (
          <p role="alert" className="gallery-state gallery-state-compact mt-8">This invitation link is not valid. Ask the person who invited you to send a new one.</p>
        ) : loading ? <p role="status" className="mt-8 text-muted-foreground">Checking your account…</p> : !user ? (
          <>
            <p className="mt-4 text-muted-foreground">Sign in, or create an account, with the email address this invitation was sent to. Your personal gallery stays yours and is not shared with the workspace.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button size="lg" type="button" onClick={onLogin}>Sign in</Button>
              <Button variant="secondary" size="lg" type="button" onClick={onSignup}>Create an account</Button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 text-muted-foreground">You are signed in as <strong className="text-ink">{user.email}</strong>. Accepting adds you to the workspace with the role you were invited for. Your personal gallery stays private to you.</p>
            <Button size="lg" type="button" disabled={busy} onClick={() => void accept()} className="mt-6">{busy ? 'Joining…' : 'Accept invitation'}</Button>
            {error && <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error} Invitations work only for the email address they were sent to, so check which account you are signed in with.</p>}
          </>
        )}
      </div>
    </section>
  )
}
