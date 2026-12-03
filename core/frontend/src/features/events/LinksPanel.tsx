import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../gallery/Dialogs'
import { stopSharing } from '../gallery/galleryApi'
import { shareUrl } from '../domains/domainLogic'
import { verifiedHost } from '../domains/domainsApi'
import { listWorkspaceLinks, type WorkspaceLink } from './eventsApi'
import type { Workspace } from '../../platform/workspaces/workspacesApi'
import { Button } from '@/components/ui/button'

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Every active client link in the workspace, so none is forgotten (for example one on an archived event). */
export function LinksPanel({ workspace }: { workspace: Workspace }) {
  const [links, setLinks] = useState<WorkspaceLink[] | null>(null)
  const [error, setError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [copied, setCopied] = useState<string | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  const [stopping, setStopping] = useState<WorkspaceLink | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [customHost, setCustomHost] = useState<string | null>(null)
  const linkUrl = (token: string) => shareUrl(token, window.location.origin, customHost)

  useEffect(() => {
    let active = true
    verifiedHost(workspace.id).then((host) => { if (active) setCustomHost(host) })
    return () => { active = false }
  }, [workspace.id])

  useEffect(() => {
    let active = true
    listWorkspaceLinks(workspace.id)
      .then((list) => { if (active) { setLinks(list); setError('') } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load the links.') })
    return () => { active = false }
  }, [workspace.id, reloadTick])

  const copy = (link: WorkspaceLink) => {
    setCopyFailed(false)
    navigator.clipboard.writeText(linkUrl(link.token)).then(() => setCopied(link.token)).catch(() => setCopyFailed(true))
  }

  const stop = (link: WorkspaceLink) => {
    setBusy(true)
    setNotice('')
    stopSharing(link.token)
      .then(() => { setNotice(`“${link.name}” is no longer shared.`); setReloadTick((tick) => tick + 1) })
      .catch((reason: unknown) => setNotice(reason instanceof Error ? reason.message : 'Could not stop sharing.'))
      .finally(() => setBusy(false))
  }

  return (
    <div>
      <h2 className="text-xl">Client links</h2>
      <p className="mt-1 text-sm text-muted-foreground">Anyone with one of these links can see that gallery&apos;s photos and its name, and nothing else in the workspace. A link works until you stop sharing it, even after an event is archived.</p>

      {notice && <p role="status" className="mt-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm">{notice}</p>}
      {copyFailed && <p role="alert" className="mt-3 text-sm text-destructive">Could not copy automatically. Open the event and copy its link from there.</p>}

      {error ? (
        <div role="alert" className="gallery-state gallery-state-compact mt-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button type="button" onClick={() => setReloadTick((tick) => tick + 1)} className="mt-4">Try again</Button>
        </div>
      ) : links === null ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading links…</p>
        : links.length === 0 ? (
          <div className="gallery-state gallery-state-compact mt-4">
            <p className="text-lg">No client links yet</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">Open an event and choose “Create client link” to share its photos with a client.</p>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
            {links.map((link) => (
              <li key={link.token} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{link.name}</p>
                  <p className="text-sm text-muted-foreground">{link.kind === 'photo' ? 'Single photo' : 'Event gallery'} · created {date(link.createdAt)}{link.archived ? ' · event archived' : ''}</p>
                </div>
                <Button variant="secondary" size="sm" type="button" disabled={busy} onClick={() => copy(link)} aria-label={`Copy link for ${link.name}`}>{copied === link.token ? 'Copied' : 'Copy link'}</Button>
                <Button variant="destructive-outline" size="sm" type="button" disabled={busy} onClick={() => setStopping(link)} aria-label={`Stop sharing ${link.name}`}>Stop sharing</Button>
              </li>
            ))}
          </ul>
        )}

      {stopping && (
        <ConfirmDialog title={`Stop sharing ${stopping.name}?`} description="The link stops working straight away, for everyone who has it. You can create a new link later." confirmLabel="Stop sharing" danger onClose={() => setStopping(null)}
          onConfirm={() => { const link = stopping; setStopping(null); stop(link) }} />
      )}
    </div>
  )
}
