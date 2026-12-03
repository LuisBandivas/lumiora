import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input, NativeSelect } from '@/components/ui/input'
import { ConfirmDialog, PromptDialog } from '../gallery/Dialogs'
import { BrandingPanel } from '../branding/BrandingPanel'
import { DomainPanel } from '../domains/DomainPanel'
import { can } from '../../platform/workspaces/permissions'
import {
  deleteWorkspace, listMembers, renameWorkspace, transferOwnership, type Member, type Workspace,
} from '../../platform/workspaces/workspacesApi'

interface Props {
  workspace: Workspace
  userId: string
  onChanged: () => Promise<void>
}

type Dialog = { kind: 'transfer'; member: Member } | { kind: 'delete' }
type Notice = { tone: 'ok' | 'error'; text: string }

export function SettingsPanel({ workspace, userId, onChanged }: Props) {
  const canRename = can(workspace.role, 'branding.manage')
  const isOwner = workspace.role === 'owner'
  const [name, setName] = useState(workspace.name)
  const [members, setMembers] = useState<Member[]>([])
  const [candidateId, setCandidateId] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)

  useEffect(() => {
    if (!isOwner) return
    let active = true
    void listMembers(workspace.id)
      .then((list) => { if (active) setMembers(list.filter((member) => member.user_id !== userId)) })
      .catch(() => { /* the transfer section simply stays empty */ })
    return () => { active = false }
  }, [isOwner, workspace.id, userId])

  async function act(work: () => Promise<void>, success: string) {
    setBusy(true)
    setNotice(null)
    try {
      await work()
      setNotice({ tone: 'ok', text: success })
      await onChanged()
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Something went wrong. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  const submitRename = (event: FormEvent) => {
    event.preventDefault()
    const next = name.trim()
    if (!next || next === workspace.name) return
    void act(() => renameWorkspace(workspace.id, next), 'Workspace renamed.')
  }

  const candidate = members.find((member) => member.user_id === candidateId)

  return (
    <div className="space-y-8">
      {notice && <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${notice.tone === 'error' ? 'border-destructive/30 bg-destructive/10 text-destructive' : 'border-line bg-surface text-ink'}`}>{notice.text}</p>}

      <section aria-labelledby="name-heading">
        <h2 id="name-heading" className="text-xl">Workspace name</h2>
        {canRename ? (
          <form onSubmit={submitRename} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-medium">Name
              <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} className="mt-1 w-full" />
            </label>
            <Button size="lg" type="submit" disabled={busy || !name.trim() || name.trim() === workspace.name}>Save name</Button>
          </form>
        ) : <p className="mt-2 text-sm text-muted-foreground">Only owners and admins can change the workspace name.</p>}
      </section>

      <BrandingPanel workspace={workspace} />

      <DomainPanel workspace={workspace} />

      {isOwner ? (
        <>
          <section aria-labelledby="transfer-heading">
            <h2 id="transfer-heading" className="text-xl">Transfer ownership</h2>
            <p className="mt-1 text-sm text-muted-foreground">Hand the workspace to another member. You become an admin. Only an existing member can receive it.</p>
            {members.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Invite someone and have them join before you can transfer ownership.</p> : (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 text-sm font-medium">New owner
                  <NativeSelect value={candidateId} onChange={(event) => setCandidateId(event.target.value)} className="mt-1 w-full">
                    <option value="">Choose a member…</option>
                    {members.map((member) => <option key={member.user_id} value={member.user_id}>{member.email}</option>)}
                  </NativeSelect>
                </label>
                <Button variant="secondary" size="lg" type="button" disabled={busy || !candidate} onClick={() => candidate && setDialog({ kind: 'transfer', member: candidate })}>Transfer…</Button>
              </div>
            )}
          </section>

          <section aria-labelledby="delete-heading" className="rounded-xl border border-destructive/30 p-4">
            <h2 id="delete-heading" className="text-xl">Delete this workspace</h2>
            <p className="mt-1 text-sm text-muted-foreground">Permanently removes the workspace, its team and pending invitations. This cannot be undone. Your personal gallery is not affected.</p>
            <Button variant="destructive-outline" type="button" disabled={busy} onClick={() => setDialog({ kind: 'delete' })} className="mt-3">Delete workspace…</Button>
          </section>
        </>
      ) : <p className="text-sm text-muted-foreground">Only the owner can transfer or delete the workspace.</p>}

      {dialog?.kind === 'transfer' && (
        <ConfirmDialog title={`Make ${dialog.member.email} the owner?`} description="They gain full control, including deleting the workspace. You become an admin and cannot undo this yourself." confirmLabel="Transfer ownership" danger onClose={() => setDialog(null)}
          onConfirm={() => { const target = dialog.member; setDialog(null); setCandidateId(''); void act(() => transferOwnership(workspace.id, target.user_id), `${target.email} is now the owner.`) }} />
      )}
      {dialog?.kind === 'delete' && (
        <PromptDialog title={`Delete ${workspace.name}?`} description={`This cannot be undone. Type the workspace name, ${workspace.name}, to confirm.`} confirmLabel="Delete workspace" expected={workspace.name} onClose={() => setDialog(null)}
          onSubmit={() => { setDialog(null); void act(() => deleteWorkspace(workspace.id), 'Workspace deleted.') }} />
      )}
    </div>
  )
}
