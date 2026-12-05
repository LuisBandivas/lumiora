import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../gallery/Dialogs'
import { listParticipants, setParticipantBlocked, type Participant } from './contributionsApi'
import { Button } from '@/components/ui/button'

interface Props {
  eventId: string
  /** Changes when photos are added or removed elsewhere, so the counts reload. */
  refreshKey: number
  onLoaded: (participants: Participant[]) => void
}

const messageOf = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

/** Everyone who has added photos, with their email and count. Blocking stops new photos and deletes nothing. */
export function ParticipantsPanel({ eventId, refreshKey, onLoaded }: Props) {
  const [rows, setRows] = useState<Participant[] | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [blocking, setBlocking] = useState<Participant | null>(null)

  useEffect(() => {
    let active = true
    listParticipants(eventId)
      .then((list) => { if (active) { setRows(list); setError(''); onLoaded(list) } })
      .catch((reason: unknown) => { if (active) setError(messageOf(reason, 'Could not load the guest list.')) })
    return () => { active = false }
    // onLoaded is a plain callback from the parent; reloading is driven by the event and the two keys only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, refreshKey, tick])

  const change = (person: Participant, blocked: boolean) => {
    setBusy(true)
    setError('')
    setParticipantBlocked(eventId, person.user_id, blocked)
      .then(() => setTick((value) => value + 1))
      .catch((reason: unknown) => setError(messageOf(reason, 'That did not work. Please try again.')))
      .finally(() => setBusy(false))
  }

  return (
    <section aria-labelledby="guests-heading" className="mt-8">
      <h3 id="guests-heading" className="text-lg">Guests</h3>
      <p className="mt-1 text-sm text-muted-foreground">People who added photos to this event. Blocking someone stops new photos from them; their photos stay until you delete them.</p>
      {error && <p role="alert" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {rows === null ? (error ? null : <p role="status" className="mt-3 text-sm text-muted-foreground">Loading guests…</p>)
        : rows.length === 0 ? <p className="gallery-state gallery-state-compact mt-3">No guest has added a photo yet.</p>
        : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {rows.map((person) => (
              <li key={person.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{person.email}</span>
                  <span className="block text-sm text-muted-foreground">{person.photo_count === 1 ? '1 photo' : `${person.photo_count} photos`}{person.blocked ? ' · Blocked' : ''}</span>
                </span>
                {person.blocked
                  ? <Button variant="secondary" size="sm" type="button" disabled={busy} onClick={() => change(person, false)} aria-label={`Unblock ${person.email}`}>Unblock</Button>
                  : <Button variant="destructive-outline" size="sm" type="button" disabled={busy} onClick={() => setBlocking(person)} aria-label={`Block ${person.email}`}>Block</Button>}
              </li>
            ))}
          </ul>
        )}
      {blocking && (
        <ConfirmDialog title={`Block ${blocking.email}?`} description="They cannot add more photos to this event. Photos they already added stay until you delete them. You can unblock them later."
          confirmLabel="Block" danger onClose={() => setBlocking(null)} onConfirm={() => { const person = blocking; setBlocking(null); change(person, true) }} />
      )}
    </section>
  )
}
