import { useEffect, useRef, useState } from 'react'
import { FiArrowLeft, FiDownload, FiTrash2, FiX } from 'react-icons/fi'
import { downloadBlob } from '../export/downloadBlob'
import { ConfirmDialog, Modal } from '../gallery/Dialogs'
import {
  cachedUrl, deleteCreation, downloadCreation, shareTarget, signedUrls, stopSharing, type GalleryCreation, type GalleryCursor,
} from '../gallery/galleryApi'
import { SharePanel } from '../gallery/SharePanel'
import { EventFormDialog } from './EventFormDialog'
import {
  deleteEvent, eventFolderId, eventShareToken, formatEventDate, listEventPhotos, setEventStatus, updateEvent, type BusinessEvent, type EventInput,
} from './eventsApi'
import { canDeletePhoto, can } from '../../platform/workspaces/permissions'
import type { Workspace } from '../../platform/workspaces/workspacesApi'

interface Props {
  event: BusinessEvent
  workspace: Workspace
  userId: string
  onBack: () => void
  /** Called after the event itself changed (renamed, archived, deleted) so the list can reload. */
  onChanged: () => void
}

interface Listing { key: string; items: GalleryCreation[]; next: GalleryCursor | null; error: string }
type Dialog = { kind: 'edit' } | { kind: 'delete-event' } | { kind: 'delete-photo'; item: GalleryCreation }

const NO_ITEMS: GalleryCreation[] = []
const messageOf = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

function PhotoViewer({ item, canDelete, busy, onClose, onDownload, onDelete }: {
  item: GalleryCreation; canDelete: boolean; busy: boolean; onClose: () => void; onDownload: () => void; onDelete: () => void
}) {
  const [full, setFull] = useState<{ path: string; url: string } | null>(null)
  const url = full?.path === item.png_path ? full.url : cachedUrl(item.thumbnail_path)
  useEffect(() => {
    let active = true
    void signedUrls([item.png_path]).then((signed) => {
      const next = signed.get(item.png_path)
      if (active && next) setFull({ path: item.png_path, url: next })
    })
    return () => { active = false }
  }, [item.png_path])
  return (
    <Modal label={`${item.title}`} onClose={onClose} className="gallery-dialog-wide">
      <div className="p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-2xl">{item.title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="gallery-icon-btn"><FiX /></button>
        </div>
        <div className="mt-4 flex justify-center rounded-xl bg-canvas p-2">
          {url ? <img src={url} alt={item.title} className="max-h-[65vh] max-w-full object-contain" /> : <span className="gallery-spinner" role="status" aria-label="Loading image" />}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={onDownload} className="gallery-btn gallery-btn-primary"><FiDownload aria-hidden="true" /> Download</button>
          {canDelete && <button type="button" disabled={busy} onClick={onDelete} className="gallery-btn gallery-btn-danger-quiet"><FiTrash2 aria-hidden="true" /> Delete photo</button>}
        </div>
      </div>
    </Modal>
  )
}

export function EventView({ event, workspace, userId, onBack, onChanged }: Props) {
  const manages = can(workspace.role, 'events.manage')
  const canShare = can(workspace.role, 'galleries.manage')
  const [folderId, setFolderId] = useState<string | null>(null)
  const [shareToken, setShareToken] = useState<string | null>(null)
  const [listing, setListing] = useState<Listing | null>(null)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<GalleryCreation | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  // The row that opened this page is gone, so move keyboard focus to the new heading instead of losing it.
  useEffect(() => { headingRef.current?.focus({ preventScroll: true }) }, [])

  // The listing belongs to one event; while it belongs to another, this one is "loading".
  const key = event.id
  const loading = listing?.key !== key
  const items = listing?.key === key ? listing.items : NO_ITEMS
  const next = listing?.key === key ? listing.next : null
  const listError = listing?.key === key ? listing.error : ''

  useEffect(() => {
    let active = true
    eventFolderId(event.id).then((id) => { if (active) setFolderId(id) }).catch((error: unknown) => { if (active) setNotice(messageOf(error, 'Could not open this event.')) })
    return () => { active = false }
  }, [event.id])

  useEffect(() => {
    if (!canShare || !folderId) return
    let active = true
    eventShareToken(folderId).then((token) => { if (active) setShareToken(token) }).catch(() => { /* the share control just stays off */ })
    return () => { active = false }
  }, [canShare, folderId])

  useEffect(() => {
    let active = true
    listEventPhotos(event.id)
      .then((page) => { if (active) setListing({ key, items: page.items, next: page.next, error: '' }) })
      .catch((error: unknown) => { if (active) setListing({ key, items: [], next: null, error: messageOf(error, 'Could not load this gallery.') }) })
    return () => { active = false }
  }, [event.id, key])

  useEffect(() => {
    const missing = items.filter((item) => !cachedUrl(item.thumbnail_path)).map((item) => item.thumbnail_path)
    if (!missing.length) return
    let active = true
    void signedUrls(missing).then((signed) => { if (active && signed.size) setUrls((current) => ({ ...current, ...Object.fromEntries(signed) })) })
    return () => { active = false }
  }, [items])

  async function act(work: () => Promise<void>) {
    setBusy(true)
    setNotice('')
    try { await work() } catch (error) { setNotice(messageOf(error, 'That did not work. Please try again.')) } finally { setBusy(false) }
  }

  const loadMore = () => {
    if (!next || loadingMore) return
    setLoadingMore(true)
    listEventPhotos(event.id, next)
      .then((page) => setListing((current) => current && current.key === key ? { ...current, items: [...current.items, ...page.items.filter((item) => !current.items.some((seen) => seen.id === item.id))], next: page.next } : current))
      .catch((error: unknown) => setNotice(messageOf(error, 'Could not load more photos.')))
      .finally(() => setLoadingMore(false))
  }

  const saveEdit = (input: EventInput) => {
    setFormError('')
    setBusy(true)
    updateEvent(event.id, input)
      .then(() => { setDialog(null); onChanged() })
      .catch((error: unknown) => setFormError(messageOf(error, 'Could not save the event.')))
      .finally(() => setBusy(false))
  }

  const toggleShare = () => act(async () => {
    if (!folderId) return
    if (shareToken) { await stopSharing(shareToken); setShareToken(null) }
    else setShareToken((await shareTarget(null, folderId)).token)
  })

  const removePhoto = (item: GalleryCreation) => act(async () => {
    await deleteCreation(item)
    setListing((current) => current ? { ...current, items: current.items.filter((entry) => entry.id !== item.id) } : current)
    setSelected(null)
  })

  const urlFor = (path: string) => urls[path] ?? cachedUrl(path)
  const archived = event.status === 'archived'
  const date = formatEventDate(event.event_date)

  return (
    <div>
      <button type="button" onClick={onBack} className="gallery-btn gallery-btn-sm"><FiArrowLeft aria-hidden="true" /> All events</button>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
<h2 ref={headingRef} tabIndex={-1} className="text-2xl sm:text-3xl">{event.name}</h2>
          <p className="mt-1 text-sm text-muted">
            {[date, event.client_name, archived ? 'Archived' : 'Active'].filter(Boolean).join(' · ')}
          </p>
        </div>
        {manages && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => { setFormError(''); setDialog({ kind: 'edit' }) }} className="gallery-btn gallery-btn-sm">Edit</button>
            <button type="button" disabled={busy} onClick={() => void act(async () => { await setEventStatus(event.id, archived ? 'active' : 'archived'); onChanged() })} className="gallery-btn gallery-btn-sm">{archived ? 'Reopen' : 'Archive'}</button>
            <button type="button" disabled={busy} onClick={() => setDialog({ kind: 'delete-event' })} className="gallery-btn gallery-btn-sm gallery-btn-danger-quiet">Delete event…</button>
          </div>
        )}
      </div>

      {archived && <p className="mt-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">This event is archived: new photos cannot be saved to it. Client links keep working until you stop sharing.</p>}
      {notice && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{notice}</p>}

      {canShare && (
        <section aria-labelledby="client-link-heading" className="mt-6">
          <h3 id="client-link-heading" className="text-lg">Client link</h3>
          <p className="mt-1 text-sm text-muted">Anyone with the link sees this event&apos;s photos and its name, not the date or client name.</p>
          {!shareToken && <button type="button" disabled={busy || !folderId} onClick={() => void toggleShare()} className="gallery-btn mt-3">Create client link</button>}
          {shareToken && <SharePanel token={shareToken} label="folder" display="this event gallery" onStop={() => void toggleShare()} />}
        </section>
      )}

      <section aria-labelledby="photos-heading" className="mt-8">
        <h3 id="photos-heading" className="text-lg">Photos</h3>
        {listError ? (
          <p role="alert" className="gallery-state mt-3">{listError}</p>
        ) : loading ? <p role="status" className="mt-3 text-sm text-muted">Loading photos…</p>
          : items.length === 0 ? (
            <p className="gallery-state gallery-state-compact mt-3">No photos yet. {archived ? 'This event is archived.' : can(workspace.role, 'content.write') ? 'Make a photo and choose this event under “Save to” on the Export screen.' : 'Operators and admins save photos here.'}</p>
          ) : (
            <>
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {items.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => setSelected(item)} aria-label={`Open ${item.title}`} className="block w-full overflow-hidden rounded-xl border border-line bg-white">
                      {urlFor(item.thumbnail_path)
                        ? <img src={urlFor(item.thumbnail_path)} alt={item.title} loading="lazy" decoding="async" className="aspect-4/3 w-full bg-canvas object-contain" />
                        : <span className="block aspect-4/3 w-full bg-canvas" aria-hidden="true" />}
                    </button>
                  </li>
                ))}
              </ul>
              {next && <button type="button" disabled={loadingMore} onClick={loadMore} className="gallery-btn mt-4">{loadingMore ? 'Loading…' : 'Load more'}</button>}
            </>
          )}
      </section>

      {selected && (
        <PhotoViewer item={selected} busy={busy} canDelete={canDeletePhoto(workspace.role, userId, selected.owner_id)} onClose={() => setSelected(null)}
          onDownload={() => void act(async () => downloadBlob(await downloadCreation(selected), `ephemora-${selected.template_id}.png`))}
          onDelete={() => setDialog({ kind: 'delete-photo', item: selected })} />
      )}
      {dialog?.kind === 'edit' && (
        <EventFormDialog title="Edit event" confirmLabel="Save changes" initial={{ name: event.name, date: event.event_date, clientName: event.client_name }} busy={busy} error={formError} onSubmit={saveEdit} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'delete-event' && (
        <ConfirmDialog title={`Delete ${event.name}?`} description="This removes the event and its empty gallery. An event that still has photos cannot be deleted: remove the photos first." confirmLabel="Delete event" danger onClose={() => setDialog(null)}
          onConfirm={() => { setDialog(null); void act(async () => { await deleteEvent(event.id); onChanged(); onBack() }) }} />
      )}
      {dialog?.kind === 'delete-photo' && (
        <ConfirmDialog title="Delete this photo?" description="It is removed from the event for everyone, including any client link. This cannot be undone." confirmLabel="Delete photo" danger onClose={() => setDialog(null)}
          onConfirm={() => { const item = dialog.item; setDialog(null); void removePhoto(item) }} />
      )}
    </div>
  )
}
