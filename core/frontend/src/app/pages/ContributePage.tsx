import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '../../features/gallery/Dialogs'
import { useAuth } from '../../features/auth/authContext'
import { rememberContribution } from '../../features/contributions/pendingContribution'
import {
  ContributionError, deleteContribution, fetchContributionInfo, fetchOwnPhoto, type ContributionInfo, type OwnPhoto,
} from '../../features/contributions/participantApi'
import { limitsLine, privacyNotice, stateMessage } from '../../features/contributions/participantMessages'

interface Props {
  /** Null when the address holds no valid token. */
  token: string | null
  /** Opens the creation journey. The page has already remembered the event. */
  onStart: () => void
  onLogin: () => void
}

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; info: ContributionInfo }
const messageOf = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

/** A guest's own photos, fetched with their session and shown as small previews. */
function OwnPhotos({ token, photos, canDelete, onDeleted }: { token: string; photos: OwnPhoto[]; canDelete: boolean; onDeleted: () => void }) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [removing, setRemoving] = useState<OwnPhoto | null>(null)
  const [error, setError] = useState('')
  const ids = photos.map((photo) => photo.id).join(',')

  useEffect(() => {
    let active = true
    const made: string[] = []
    void Promise.all(photos.map(async (photo) => {
      try {
        const url = URL.createObjectURL(await fetchOwnPhoto(token, photo.id))
        if (!active) { URL.revokeObjectURL(url); return }
        made.push(url)
        setUrls((current) => ({ ...current, [photo.id]: url }))
      } catch { /* the tile keeps its placeholder */ }
    }))
    return () => { active = false; made.forEach((url) => URL.revokeObjectURL(url)) }
    // The list is identified by its ids; the array itself is a new object on every load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, ids])

  const remove = (photo: OwnPhoto) => {
    setError('')
    deleteContribution(token, photo.id).then(onDeleted).catch((reason: unknown) => setError(messageOf(reason, 'Could not delete the photo. Please try again.')))
  }

  return (
    <section aria-labelledby="own-photos-heading" className="mt-8">
      <h2 id="own-photos-heading" className="text-xl">Your photos</h2>
      {error && <p role="alert" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      <ul className="gallery-grid mt-3">
        {photos.map((photo) => (
          <li key={photo.id} className="relative">
            <div className="gallery-tile">
              {urls[photo.id] ? <img src={urls[photo.id]} alt={photo.title} loading="lazy" decoding="async" /> : <span className="gallery-skeleton absolute inset-0" />}
              <span className="gallery-tile-overlay"><span className="truncate">{photo.review_status === 'pending' ? 'Waiting for the host' : photo.title}</span></span>
            </div>
            {canDelete && <Button variant="destructive-outline" size="sm" type="button" onClick={() => setRemoving(photo)} aria-label={`Delete ${photo.title}`} className="mt-2 w-full">Delete</Button>}
          </li>
        ))}
      </ul>
      {removing && (
        <ConfirmDialog title="Delete this photo?" description="It is removed from the event. This cannot be undone." confirmLabel="Delete photo" danger
          onClose={() => setRemoving(null)} onConfirm={() => { const photo = removing; setRemoving(null); remove(photo) }} />
      )}
    </section>
  )
}

/**
 * Where an event's guest link lands. It says what the event is, what will happen to a photo, and why adding is not
 * possible when it is not. Making a photo needs no account; signing in is asked for only when saving.
 */
export function ContributePage({ token, onStart, onLogin }: Props) {
  const { user, loading } = useAuth()
  const [load, setLoad] = useState<Load>(() => token ? { status: 'loading' } : { status: 'error', message: 'This link is not valid. Ask the host for the current link.' })
  const [tick, setTick] = useState(0)
  const userId = user?.id ?? null

  useEffect(() => {
    if (loading || !token) return
    const controller = new AbortController()
    fetchContributionInfo(token, controller.signal)
      .then((info) => { setLoad({ status: 'ready', info }); rememberContribution(token) })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setLoad({ status: 'error', message: reason instanceof ContributionError && reason.status === 404 ? 'This link is not valid, or the host has replaced it. Ask the host for the current link.' : 'Could not open this event. Check your connection and try again.' })
      })
    return () => controller.abort()
  }, [token, loading, userId, tick])

  const info = load.status === 'ready' ? load.info : null
  const problem = info ? stateMessage(info.state) : null
  const canMake = info?.state === 'open'

  return (
    <section className="gallery-page flex-1 px-4 py-12" aria-labelledby="contribute-heading">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[.22em] text-primary">Event photos</p>
        <h1 id="contribute-heading" className="mt-3 text-4xl">{info ? info.event_name : 'Add your photos'}</h1>

        {load.status === 'loading' && <p role="status" className="gallery-state mt-8">Opening the event…</p>}
        {load.status === 'error' && (
          <div role="alert" className="gallery-state mt-8">
            <p>{load.message}</p>
            <Button variant="secondary" type="button" onClick={() => { setLoad({ status: 'loading' }); setTick((value) => value + 1) }} className="mt-4">Try again</Button>
          </div>
        )}

        {info && (
          <>
            <p className="mt-3 text-lg text-muted-foreground">Make a photo in Ephemora, then save it to this event for the host.</p>
            {problem ? <p role="status" className="mt-6 rounded-xl border border-line bg-surface px-4 py-3">{problem}</p> : (
              <>
                <ol className="mt-6 list-decimal space-y-1 pl-5 text-muted-foreground">
                  <li>Choose a look, then take or upload your photos. You do not need an account for this.</li>
                  <li>On the last step, sign in (we can email you a code) and save to {info.event_name}.</li>
                </ol>
                <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {privacyNotice(info).map((line) => <li key={line}>{line}</li>)}
                </ul>
                <p className="mt-3 text-sm text-muted-foreground">{limitsLine(info)}{info.signed_in ? ` You have added ${info.my_count}.` : ''}</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Button size="lg" type="button" disabled={!canMake} onClick={() => { if (token) rememberContribution(token); onStart() }}>Make a photo</Button>
                  {!user && !loading && <Button variant="secondary" size="lg" type="button" onClick={onLogin}>Sign in first</Button>}
                </div>
              </>
            )}
            {info.visibility === 'link' && info.view_token && (
              <p className="mt-6 text-sm"><a className="underline underline-offset-4" href={`/share/${info.view_token}`}>See the event gallery</a></p>
            )}
            {token && info.signed_in && info.mine.length > 0 && <OwnPhotos token={token} photos={info.mine} canDelete={info.participants_can_delete} onDeleted={() => setTick((value) => value + 1)} />}
            {info.signed_in && info.mine.length === 0 && info.my_count > 0 && info.visibility === 'team' && (
              <p className="mt-6 text-sm text-muted-foreground">You have added {info.my_count}. The host chose to show photos to their team only, so they are not listed here.</p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
