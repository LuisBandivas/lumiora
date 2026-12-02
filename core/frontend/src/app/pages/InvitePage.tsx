import { useEffect, useState } from 'react'
import { useAuth } from '../../features/auth/authContext'
import { forgetInvite, INVITE_TOKEN_PATTERN, rememberInvite } from '../../features/team/pendingInvite'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import { acceptInvitation } from '../../platform/workspaces/workspacesApi'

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
        <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#a26f65]">Business workspace</p>
        <h1 id="invite-title" className="mt-3 text-4xl">You have been invited</h1>
        {!valid ? (
          <p role="alert" className="gallery-state gallery-state-compact mt-8">This invitation link is not valid. Ask the person who invited you to send a new one.</p>
        ) : loading ? <p role="status" className="mt-8 text-muted">Checking your account…</p> : !user ? (
          <>
            <p className="mt-4 text-muted">Sign in, or create an account, with the email address this invitation was sent to. Your personal gallery stays yours and is not shared with the workspace.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={onLogin} className="gallery-btn gallery-btn-primary gallery-btn-lg">Sign in</button>
              <button type="button" onClick={onSignup} className="gallery-btn gallery-btn-lg">Create an account</button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 text-muted">You are signed in as <strong className="text-ink">{user.email}</strong>. Accepting adds you to the workspace with the role you were invited for. Your personal gallery stays private to you.</p>
            <button type="button" disabled={busy} onClick={() => void accept()} className="gallery-btn gallery-btn-primary gallery-btn-lg mt-6">{busy ? 'Joining…' : 'Accept invitation'}</button>
            {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error} Invitations work only for the email address they were sent to, so check which account you are signed in with.</p>}
          </>
        )}
      </div>
    </section>
  )
}
