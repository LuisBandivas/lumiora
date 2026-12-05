import { useEffect, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../gallery/Dialogs'
import { cachedUrl, deleteCreation, signedUrls, type GalleryCreation } from '../gallery/galleryApi'
import { approvePhoto, dismissReport, listHeldPhotos, listReportedPhotos, type PhotoReport } from './contributionsApi'
import { Button } from '@/components/ui/button'

interface Props {
  workspaceId: string
  folderId: string | null
  /** Whether the event holds new photos for review. With it off the "waiting" list is shown only if photos are still held. */
  approveFirst: boolean
  /** Called after a photo is approved or deleted, so the main gallery and the guest counts reload. */
  onChanged: () => void
}

interface Loaded { held: GalleryCreation[]; reported: { report: PhotoReport; photo: GalleryCreation }[] }
const messageOf = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

/** Photos that wait for approval, and photos guests reported. A report deletes nothing; the host decides. */
export function ReviewQueue({ workspaceId, folderId, approveFirst, onChanged }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [deleting, setDeleting] = useState<GalleryCreation | null>(null)

  useEffect(() => {
    if (!folderId) return
    let active = true
    Promise.all([listHeldPhotos(folderId), listReportedPhotos(workspaceId, folderId)])
      .then(([held, reported]) => { if (active) { setLoaded({ held, reported }); setError('') } })
      .catch((reason: unknown) => { if (active) setError(messageOf(reason, 'Could not load the photos waiting for review.')) })
    return () => { active = false }
  }, [workspaceId, folderId, tick])

  useEffect(() => {
    if (!loaded) return
    const paths = [...loaded.held, ...loaded.reported.map((entry) => entry.photo)].map((photo) => photo.thumbnail_path).filter((path) => !cachedUrl(path))
    if (!paths.length) return
    let active = true
    void signedUrls(paths).then((signed) => { if (active && signed.size) setUrls((current) => ({ ...current, ...Object.fromEntries(signed) })) })
    return () => { active = false }
  }, [loaded])

  const run = (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    work()
      .then(() => { setTick((value) => value + 1); onChanged() })
      .catch((reason: unknown) => setError(messageOf(reason, 'That did not work. Please try again.')))
      .finally(() => setBusy(false))
  }

  const urlFor = (path: string) => urls[path] ?? cachedUrl(path)
  const hasItems = loaded ? loaded.held.length + loaded.reported.length > 0 : false
  if (!error && (!loaded || (!hasItems && !approveFirst))) return null

  const tile = (photo: GalleryCreation, note: string | null, actions: ReactNode) => (
    <li key={`${photo.id}-${note ?? 'held'}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
      {urlFor(photo.thumbnail_path) ? <img src={urlFor(photo.thumbnail_path)} alt={photo.title} className="size-16 rounded-lg object-cover ring-1 ring-border" /> : <span className="gallery-skeleton size-16 rounded-lg" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{photo.title}</span>
        {note && <span className="block text-sm text-muted-foreground">Reported: {note}</span>}
      </span>
      <span className="flex flex-wrap gap-2">{actions}</span>
    </li>
  )

  return (
    <section aria-labelledby="review-heading" className="mt-8">
      <h3 id="review-heading" className="text-lg">Waiting for review</h3>
      {error && <p role="alert" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {loaded && !hasItems && <p className="gallery-state gallery-state-compact mt-3">Nothing is waiting. New guest photos will appear here until you approve them.</p>}
      {loaded && loaded.held.length > 0 && (
        <>
          <p className="mt-1 text-sm text-muted-foreground">These photos are hidden from guests and the client link until you approve them.</p>
          <ul aria-label="Photos waiting for approval" className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {loaded.held.map((photo) => tile(photo, null, (
              <>
                <Button size="sm" type="button" disabled={busy} onClick={() => run(() => approvePhoto(photo.id))} aria-label={`Approve ${photo.title}`}>Approve</Button>
                <Button variant="destructive-outline" size="sm" type="button" disabled={busy} onClick={() => setDeleting(photo)} aria-label={`Delete ${photo.title}`}>Delete</Button>
              </>
            )))}
          </ul>
        </>
      )}
      {loaded && loaded.reported.length > 0 && (
        <>
          <h4 className="mt-5 text-base">Reported by guests</h4>
          <p className="mt-1 text-sm text-muted-foreground">Reporting does not remove a photo. Delete it, or dismiss the report to keep it.</p>
          <ul aria-label="Reported photos" className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {loaded.reported.map(({ report, photo }) => tile(photo, report.reason ?? 'no reason given', (
              <>
                <Button variant="secondary" size="sm" type="button" disabled={busy} onClick={() => run(() => dismissReport(report.id))} aria-label={`Dismiss report on ${photo.title}`}>Dismiss</Button>
                <Button variant="destructive-outline" size="sm" type="button" disabled={busy} onClick={() => setDeleting(photo)} aria-label={`Delete ${photo.title}`}>Delete</Button>
              </>
            )))}
          </ul>
        </>
      )}
      {deleting && (
        <ConfirmDialog title="Delete this photo?" description="It is removed from the event for everyone, including the client link. This cannot be undone." confirmLabel="Delete photo" danger
          onClose={() => setDeleting(null)} onConfirm={() => { const photo = deleting; setDeleting(null); run(() => deleteCreation(photo)) }} />
      )}
    </section>
  )
}
