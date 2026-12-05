import { useEffect, useRef, useState } from 'react'
import { FiArrowLeft, FiDownload, FiTrash2 } from 'react-icons/fi'
import { downloadBlob } from '../export/downloadBlob'
import { ConfirmDialog } from '../gallery/Dialogs'
import {
  cachedUrl, deleteCreation, downloadCreation, shareTarget, signedUrls, stopSharing, type GalleryCreation, type GalleryCursor,
} from '../gallery/galleryApi'
import { verifiedHost } from '../domains/domainsApi'
import { PhotoGrid } from '../gallery/PhotoGrid'
import { PhotoViewer } from '../gallery/PhotoViewer'
import { SharePanel } from '../gallery/SharePanel'
import { ContributionSection } from '../contributions/ContributionSection'
import type { Participant } from '../contributions/contributionsApi'
import { EventFormDialog } from './EventFormDialog'
import {
  deleteEvent, eventFolderId, eventShareToken, formatEventDate, listEventPhotos, setEventStatus, updateEvent, type BusinessEvent, type EventInput,
} from './eventsApi'
import { canDeletePhoto, can } from '../../platform/workspaces/permissions'
import type { Workspace } from '../../platform/workspaces/workspacesApi'
import { Button } from '@/components/ui/button'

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

export function EventView({ event, workspace, userId, onBack, onChanged }: Props) {
  const manages = can(workspace.role, 'events.manage')
  const canShare = can(workspace.role, 'galleries.manage')
  const [folderId, setFolderId] = useState<string | null>(null)
  const [shareToken, setShareToken] = useState<string | null>(null)
  const [customHost, setCustomHost] = useState<string | null>(null)
  const [listing, setListing] = useState<Listing | null>(null)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  // Guests are listed by the guest photo section; the viewer uses the list to say who added a photo.
  const [guests, setGuests] = useState<Participant[]>([])
  const [photoRefresh, setPhotoRefresh] = useState(0)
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

  // Only people who can create links look up the domain; it decides which address the link is shown on.
  useEffect(() => {
    if (!canShare) return
    let active = true
    verifiedHost(workspace.id).then((host) => { if (active) setCustomHost(host) })
    return () => { active = false }
  }, [canShare, workspace.id])

  useEffect(() => {
    let active = true
    listEventPhotos(event.id)
      .then((page) => { if (active) setListing({ key, items: page.items, next: page.next, error: '' }) })
      .catch((error: unknown) => { if (active) setListing({ key, items: [], next: null, error: messageOf(error, 'Could not load this gallery.') }) })
    return () => { active = false }
  }, [event.id, key, photoRefresh])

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
    setSelectedId(null)
  })

  const urlFor = (path: string) => urls[path] ?? cachedUrl(path)
  const selectedIndex = items.findIndex((entry) => entry.id === selectedId)
  const selected = selectedIndex >= 0 ? items[selectedIndex] : undefined
  const step = (direction: -1 | 1) => {
    const target = items[selectedIndex + direction]
    if (target) setSelectedId(target.id)
    else if (direction === 1) loadMore()
  }
  const archived = event.status === 'archived'
  const date = formatEventDate(event.event_date)

  return (
    <div>
      <Button variant="secondary" size="sm" type="button" onClick={onBack}><FiArrowLeft aria-hidden="true" /> All events</Button>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
<h2 ref={headingRef} tabIndex={-1} className="text-2xl sm:text-3xl">{event.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {[date, event.client_name, archived ? 'Archived' : 'Active'].filter(Boolean).join(' · ')}
          </p>
        </div>
        {manages && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" type="button" disabled={busy} onClick={() => { setFormError(''); setDialog({ kind: 'edit' }) }}>Edit</Button>
            <Button variant="secondary" size="sm" type="button" disabled={busy} onClick={() => void act(async () => { await setEventStatus(event.id, archived ? 'active' : 'archived'); onChanged() })}>{archived ? 'Reopen' : 'Archive'}</Button>
            <Button variant="destructive-outline" size="sm" type="button" disabled={busy} onClick={() => setDialog({ kind: 'delete-event' })}>Delete event…</Button>
          </div>
        )}
      </div>

      {archived && <p className="mt-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted-foreground">This event is archived: new photos cannot be saved to it. Client links keep working until you stop sharing.</p>}
      {notice && <p role="alert" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{notice}</p>}

      {canShare && (
        <section aria-labelledby="client-link-heading" className="mt-6">
          <h3 id="client-link-heading" className="text-lg">Client link</h3>
          <p className="mt-1 text-sm text-muted-foreground">Anyone with the link sees this event&apos;s photos and its name, not the date or client name.</p>
          {!shareToken && <Button variant="secondary" type="button" disabled={busy || !folderId} onClick={() => void toggleShare()} className="mt-3">Create client link</Button>}
          {shareToken && <SharePanel token={shareToken} label="folder" display="this event gallery" customHost={customHost} onStop={() => void toggleShare()} />}
        </section>
      )}

      {manages && <ContributionSection event={event} folderId={folderId} refreshKey={photoRefresh} onParticipants={setGuests} onPhotosChanged={() => setPhotoRefresh((value) => value + 1)} />}

      <section aria-labelledby="photos-heading" className="mt-8">
        <h3 id="photos-heading" className="text-lg">Photos</h3>
        {listError ? (
          <p role="alert" className="gallery-state mt-3">{listError}</p>
        ) : loading ? <p role="status" className="mt-3 text-sm text-muted-foreground">Loading photos…</p>
          : items.length === 0 ? (
            <p className="gallery-state gallery-state-compact mt-3">No photos yet. {archived ? 'This event is archived.' : can(workspace.role, 'content.write') ? 'Make a photo and choose this event under “Save to” on the Export screen.' : 'Operators and admins save photos here.'}</p>
          ) : (
            <>
              <div className="mt-3"><PhotoGrid items={items} urlFor={urlFor} onOpen={(item) => setSelectedId(item.id)} /></div>
              {next && <Button variant="secondary" type="button" disabled={loadingMore} onClick={loadMore} className="mt-4">{loadingMore ? 'Loading…' : 'Load more'}</Button>}
            </>
          )}
      </section>

      {selected && (
        <PhotoViewer title={selected.title} pngPath={selected.png_path} thumbUrl={urlFor(selected.thumbnail_path)} position={selectedIndex} total={items.length} onStep={step} onClose={() => setSelectedId(null)}>
          {manages && selected.contributed && (
            <p className="mt-3 text-sm text-muted-foreground">
              Added by a guest{guests.find((guest) => guest.user_id === selected.owner_id)?.email ? `: ${guests.find((guest) => guest.user_id === selected.owner_id)?.email}` : ''}
              {selected.review_status === 'pending' ? ' · Waiting for your approval' : ''}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button type="button" disabled={busy} onClick={() => void act(async () => downloadBlob(await downloadCreation(selected), `ephemora-${selected.template_id}.png`))}><FiDownload aria-hidden="true" /> Download</Button>
            {canDeletePhoto(workspace.role, userId, selected.owner_id) && <Button variant="destructive-outline" type="button" disabled={busy} onClick={() => setDialog({ kind: 'delete-photo', item: selected })}><FiTrash2 aria-hidden="true" /> Delete photo</Button>}
          </div>
        </PhotoViewer>
      )}
      {dialog?.kind === 'edit' && (
        <EventFormDialog title="Edit event" confirmLabel="Save changes" initial={{ name: event.name, date: event.event_date, clientName: event.client_name, welcomeMessage: event.welcome_message ?? null }} busy={busy} error={formError} onSubmit={saveEdit} onClose={() => setDialog(null)} />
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
