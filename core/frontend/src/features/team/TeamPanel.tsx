import { useEffect, useState, type FormEvent } from 'react'
import { ConfirmDialog } from '../gallery/Dialogs'
import { CopyLink } from './CopyLink'
import {
  assignableRoles, can, canManageMember, ROLE_LABELS, ROLE_SUMMARIES, type InviteRole,
} from '../../platform/workspaces/permissions'
import {
  changeMemberRole, inviteLink, inviteMember, listInvitations, listMembers, removeMember, revokeInvitation,
  type Invitation, type Member, type Workspace,
} from '../../platform/workspaces/workspacesApi'

interface Props {
  workspace: Workspace
  userId: string
  /** Called after changes that affect which workspaces the user belongs to (for example leaving). */
  onChanged: () => Promise<void>
}

type Dialog = { kind: 'remove'; member: Member } | { kind: 'leave' }
type Notice = { tone: 'ok' | 'error'; text: string }

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export function TeamPanel({ workspace, userId, onChanged }: Props) {
  const manages = can(workspace.role, 'members.manage')
  const roles = assignableRoles(workspace.role)
  const [members, setMembers] = useState<Member[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [loading, setLoading] = useState(manages)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [freshLink, setFreshLink] = useState<{ email: string; link: string } | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [email, setEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<InviteRole>('operator')

  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    if (!manages) return
    let active = true
    Promise.all([listMembers(workspace.id), listInvitations(workspace.id)])
      .then(([nextMembers, nextInvitations]) => {
        if (!active) return
        setMembers(nextMembers)
        setInvitations(nextInvitations)
        setLoading(false)
      })
      .catch((error: unknown) => {
        if (!active) return
        setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not load the team.' })
        setLoading(false)
      })
    return () => { active = false }
  }, [manages, workspace.id, reloadTick])

  async function act(work: () => Promise<void>, success?: string) {
    setBusy(true)
    setNotice(null)
    try {
      await work()
      if (success) setNotice({ tone: 'ok', text: success })
      setReloadTick((tick) => tick + 1)
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Something went wrong. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  const submitInvite = (event: FormEvent) => {
    event.preventDefault()
    const address = email.trim()
    if (!address) return
    setFreshLink(null)
    void act(async () => {
      const token = await inviteMember(workspace.id, address, inviteRole)
      setFreshLink({ email: address, link: inviteLink(token, window.location.origin) })
      setEmail('')
    })
  }

  async function confirm(current: Dialog) {
    setDialog(null)
    if (current.kind === 'remove') {
      await act(() => removeMember(workspace.id, current.member.user_id), `${current.member.email} was removed.`)
    } else {
      await act(async () => { await removeMember(workspace.id, userId); await onChanged() })
    }
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="your-role">
        <h2 id="your-role" className="text-xl">Your role: {ROLE_LABELS[workspace.role]}</h2>
        <p className="mt-1 text-sm text-muted">{ROLE_SUMMARIES[workspace.role]}</p>
        <p className="mt-1 text-sm text-muted">Events and client galleries are not available yet. Roles apply to them when they arrive.</p>
      </section>

      {notice && <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${notice.tone === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-line bg-surface text-ink'}`}>{notice.text}</p>}

      {!manages ? (
        <section aria-labelledby="team-heading">
          <h2 id="team-heading" className="text-xl">Team</h2>
          <p className="mt-1 text-sm text-muted">Owners and admins manage the team and can see who is in it.</p>
          <button type="button" disabled={busy} onClick={() => setDialog({ kind: 'leave' })} className="gallery-btn gallery-btn-danger-quiet mt-4">Leave this workspace</button>
        </section>
      ) : (
        <>
          <section aria-labelledby="invite-heading">
            <h2 id="invite-heading" className="text-xl">Invite someone</h2>
            <p className="mt-1 text-sm text-muted">They sign in (or create an account) with this email address and open the link you send them.</p>
            <form onSubmit={submitInvite} className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-sm font-medium">Email address
                <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" className="gallery-input mt-1 w-full" />
              </label>
              <label className="text-sm font-medium">Role
                <select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as InviteRole)} className="gallery-input mt-1 block">
                  {roles.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
                </select>
              </label>
              <button type="submit" disabled={busy || !email.trim()} className="gallery-btn gallery-btn-primary gallery-btn-lg">Create invite link</button>
            </form>
            <p className="mt-2 text-xs text-muted">{ROLE_SUMMARIES[inviteRole]}</p>
            {freshLink && (
              <div className="mt-4 rounded-xl border border-line bg-surface p-4">
                <p className="text-sm font-medium">Invite link for {freshLink.email}</p>
                <p className="mb-3 mt-1 text-sm text-muted">Ephemora does not send email yet, so send this link to them yourself. It works only for that email address and expires in 7 days.</p>
                <CopyLink link={freshLink.link} label={`Invite link for ${freshLink.email}`} />
              </div>
            )}
          </section>

          {invitations.length > 0 && (
            <section aria-labelledby="pending-heading">
              <h2 id="pending-heading" className="text-xl">Pending invitations</h2>
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{invitation.email}</p>
                      <p className="text-sm text-muted">{ROLE_LABELS[invitation.role]} · expires {date(invitation.expires_at)}</p>
                    </div>
                    <button type="button" disabled={busy} onClick={() => setFreshLink({ email: invitation.email, link: inviteLink(invitation.token, window.location.origin) })} className="gallery-btn gallery-btn-sm">Show link</button>
                    <button type="button" disabled={busy || (workspace.role === 'admin' && invitation.role === 'admin')} onClick={() => void act(() => revokeInvitation(invitation.id), `Invitation for ${invitation.email} was revoked.`)} className="gallery-btn gallery-btn-sm gallery-btn-danger-quiet">Revoke</button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="members-heading">
            <h2 id="members-heading" className="text-xl">Members</h2>
            {loading ? <p role="status" className="mt-3 text-sm text-muted">Loading the team…</p> : (
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
                {members.map((member) => {
                  const isMe = member.user_id === userId
                  const editable = !isMe && canManageMember(workspace.role, member.role)
                  return (
                    <li key={member.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="gallery-avatar gallery-avatar-sm" aria-hidden="true"><span>{member.email.charAt(0).toUpperCase()}</span></div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{member.email}{isMe && <span className="font-normal text-muted"> (you)</span>}</p>
                        <p className="text-sm text-muted">Joined {date(member.joined_at)}</p>
                      </div>
                      {editable ? (
                        <select aria-label={`Role for ${member.email}`} value={member.role} disabled={busy} onChange={(event) => void act(() => changeMemberRole(workspace.id, member.user_id, event.target.value as InviteRole), `${member.email} is now ${ROLE_LABELS[event.target.value as InviteRole]}.`)} className="gallery-input py-1 text-sm">
                          {roles.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
                        </select>
                      ) : <span className="rounded-full border border-line px-3 py-1 text-xs">{ROLE_LABELS[member.role]}</span>}
                      {editable && <button type="button" disabled={busy} onClick={() => setDialog({ kind: 'remove', member })} className="gallery-btn gallery-btn-sm gallery-btn-danger-quiet">Remove</button>}
                      {isMe && member.role !== 'owner' && <button type="button" disabled={busy} onClick={() => setDialog({ kind: 'leave' })} className="gallery-btn gallery-btn-sm gallery-btn-danger-quiet">Leave</button>}
                    </li>
                  )
                })}
              </ul>
            )}
            {workspace.role === 'owner' && <p className="mt-2 text-xs text-muted">To leave as the owner, transfer ownership in Settings first.</p>}
          </section>
        </>
      )}

      {dialog?.kind === 'remove' && (
        <ConfirmDialog title={`Remove ${dialog.member.email}?`} description="They lose access to this workspace immediately. You can invite them again later." confirmLabel="Remove" danger onClose={() => setDialog(null)} onConfirm={() => void confirm(dialog)} />
      )}
      {dialog?.kind === 'leave' && (
        <ConfirmDialog title={`Leave ${workspace.name}?`} description="You lose access to this workspace. Your personal gallery is not affected. You would need a new invitation to rejoin." confirmLabel="Leave workspace" danger onClose={() => setDialog(null)} onConfirm={() => void confirm(dialog)} />
      )}
    </div>
  )
}
