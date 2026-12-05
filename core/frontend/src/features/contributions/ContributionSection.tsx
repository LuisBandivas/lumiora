import { useEffect, useState } from 'react'
import { ContributeLinkPanel } from './ContributeLinkPanel'
import { ContributionForm } from './ContributionForm'
import {
  fetchContributionLimits, getContributionSettings, rotateContributionLink, saveContributionSettings,
  type ContributionInput, type ContributionLimits, type ContributionSettings, type Participant,
} from './contributionsApi'
import { ParticipantsPanel } from './ParticipantsPanel'
import { ReviewQueue } from './ReviewQueue'
import type { BusinessEvent } from '../events/eventsApi'

interface Props {
  event: BusinessEvent
  folderId: string | null
  /** Called when photos were approved or deleted here, so the event's photo list reloads. */
  onPhotosChanged: () => void
  /** Called with the guest list so the photo viewer can say who added a photo. */
  onParticipants: (participants: Participant[]) => void
  /** Bumped by the parent when photos changed elsewhere. */
  refreshKey: number
}

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; settings: ContributionSettings | null }
const messageOf = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback
// The form starts over only when what is stored changes, so making a new guest link does not wipe edits in progress.
const formKey = (settings: ContributionSettings | null) => settings
  ? [settings.enabled, settings.event_cap, settings.expires_at, settings.participants_can_delete, settings.approve_first, settings.visibility].join('|')
  : 'new'

/** Everything an owner or admin needs for guest photos on one event: settings, the guest link, guests and the review list. */
export function ContributionSection({ event, folderId, onPhotosChanged, onParticipants, refreshKey }: Props) {
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [limits, setLimits] = useState<ContributionLimits | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [tick, setTick] = useState(0)
  const [localKey, setLocalKey] = useState(0)
  const [now] = useState(() => Date.now())

  useEffect(() => {
    let active = true
    getContributionSettings(event.id)
      .then((settings) => { if (active) setLoad({ status: 'ready', settings }) })
      .catch((reason: unknown) => { if (active) setLoad({ status: 'error', message: messageOf(reason, 'Could not load the guest photo settings.') }) })
    return () => { active = false }
  }, [event.id, tick])

  const token = load.status === 'ready' ? load.settings?.token : undefined
  useEffect(() => {
    if (!token) return
    let active = true
    void fetchContributionLimits(token).then((value) => { if (active) setLimits(value) })
    return () => { active = false }
  }, [token])

  const act = (work: () => Promise<void>, done?: () => void) => {
    setBusy(true)
    setError('')
    setSaved(false)
    work()
      .then(() => { setTick((value) => value + 1); done?.() })
      .catch((reason: unknown) => setError(messageOf(reason, 'That did not work. Please try again.')))
      .finally(() => setBusy(false))
  }

  const save = (input: ContributionInput) => act(async () => { await saveContributionSettings(event.id, input) }, () => setSaved(true))
  const rotate = () => act(async () => { await rotateContributionLink(event.id) })
  const photosChanged = () => { setLocalKey((value) => value + 1); onPhotosChanged() }

  const settings = load.status === 'ready' ? load.settings : null
  const archived = event.status === 'archived'
  const expired = settings ? new Date(settings.expires_at).getTime() <= now : false

  return (
    <section aria-labelledby="guest-photos-heading" className="mt-8">
      <h3 id="guest-photos-heading" className="text-lg">Guest photos</h3>
      <p className="mt-1 text-sm text-muted-foreground">Let guests who are signed in save photos they make in Ephemora straight into this event. They get no access to anything else in your workspace.</p>
      {load.status === 'loading' && <p role="status" className="mt-3 text-sm text-muted-foreground">Loading guest photo settings…</p>}
      {load.status === 'error' && <p role="alert" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{load.message}</p>}
      {load.status === 'ready' && (
        <>
          {archived && <p className="mt-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted-foreground">This event is archived, so guests cannot add photos until you reopen it.</p>}
          {settings && settings.enabled && expired && <p className="mt-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted-foreground">The guest link has expired. Choose a later last day to let guests add photos again.</p>}
          {settings && !settings.enabled && <p className="mt-3 text-sm text-muted-foreground">Guest photos are switched off. The link below does not accept photos until you switch them on.</p>}
          {/* Remounted after each save so the fields show exactly what was stored. */}
          <ContributionForm key={formKey(settings)} settings={settings} limits={limits} busy={busy} error={error} onSave={save} />
          {saved && !error && <p role="status" className="mt-3 text-sm text-muted-foreground">Saved.</p>}
          {settings && <ContributeLinkPanel key={settings.token} token={settings.token} enabled={settings.enabled} busy={busy} onRotate={rotate} />}
          {settings && <ParticipantsPanel eventId={event.id} refreshKey={localKey + refreshKey} onLoaded={onParticipants} />}
          {settings && <ReviewQueue workspaceId={event.workspace_id} folderId={folderId} approveFirst={settings.approve_first} onChanged={photosChanged} />}
        </>
      )}
    </section>
  )
}
