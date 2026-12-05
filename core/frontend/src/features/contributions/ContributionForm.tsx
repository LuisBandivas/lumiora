import { useState, type FormEvent } from 'react'
import { ChoiceGroup } from '@/components/ui/ChoiceGroup'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { dateToExpiry, EVENT_CAP_MAX, expiryToDate, megabytes, parseCap, VISIBILITY_CHOICES, visibilityHelp, type Visibility } from './contributionLogic'
import type { ContributionInput, ContributionLimits, ContributionSettings } from './contributionsApi'

interface Props {
  /** Null the first time: the fields start empty and the platform defaults apply. */
  settings: ContributionSettings | null
  limits: ContributionLimits | null
  busy: boolean
  error: string
  onSave: (input: ContributionInput) => void
}

const ON_OFF = [{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]
const flag = (value: boolean) => (value ? 'on' : 'off')

/** The host's guest-photo settings. Blank limit or day means "use the default"; saving never deletes any photo. */
export function ContributionForm({ settings, limits, busy, error, onSave }: Props) {
  const [enabled, setEnabled] = useState(flag(settings?.enabled ?? false))
  const [cap, setCap] = useState(settings ? String(settings.event_cap) : '')
  const [day, setDay] = useState(settings ? expiryToDate(settings.expires_at) : '')
  const [canDelete, setCanDelete] = useState(flag(settings?.participants_can_delete ?? false))
  const [approveFirst, setApproveFirst] = useState(flag(settings?.approve_first ?? false))
  const [visibility, setVisibility] = useState<Visibility>(settings?.visibility ?? 'team')
  const [problem, setProblem] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = parseCap(cap)
    if (!parsed.ok) { setProblem(`The photo limit must be a whole number from 1 to ${EVENT_CAP_MAX}, or blank to use the default.`); return }
    const expiresAt = day ? dateToExpiry(day) : null
    if (day && !expiresAt) { setProblem('Choose a valid last day.'); return }
    setProblem('')
    onSave({ enabled: enabled === 'on', eventCap: parsed.cap, expiresAt, participantsCanDelete: canDelete === 'on', approveFirst: approveFirst === 'on', visibility })
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-5">
      <ChoiceGroup legend="Guest photos" name="contribution-enabled" value={enabled} choices={ON_OFF} onChange={setEnabled} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Photo limit for the event
          <Input type="number" inputMode="numeric" min={1} max={EVENT_CAP_MAX} value={cap} onChange={(event) => setCap(event.target.value)} placeholder="Default" className="mt-1 w-full" />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">Most photos guests can add in total, up to {EVENT_CAP_MAX}. Lowering it never deletes photos; it only stops new ones.</span>
        </label>
        <label className="block text-sm font-medium">Last day to add photos
          <Input type="date" value={day} onChange={(event) => setDay(event.target.value)} className="mt-1 w-full" />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">Guests can add photos until the end of this day (UTC). Leave blank for the default, a week after the event.</span>
        </label>
      </div>
      {limits && (
        <p className="text-sm text-muted-foreground">Each guest can add up to {limits.max_photos_per_account} photos to this event, up to {megabytes(limits.max_photo_bytes)} MB each. These limits are set by Ephemora.</p>
      )}
      <ChoiceGroup legend="Guests can delete their own photos" name="contribution-delete" value={canDelete} choices={ON_OFF} onChange={setCanDelete} />
      <ChoiceGroup legend="Check photos before they appear" name="contribution-review" value={approveFirst} choices={ON_OFF} onChange={setApproveFirst} />
      {approveFirst === 'on' && <p className="-mt-3 text-sm text-muted-foreground">New photos wait in the list below until you approve them. Guests and the client link do not show them before that.</p>}
      <div>
        <ChoiceGroup legend="Who sees the gallery" name="contribution-visibility" value={visibility} choices={VISIBILITY_CHOICES.map(({ id, label }) => ({ id, label }))} onChange={(id) => setVisibility(id as Visibility)} />
        <p className="mt-2 text-sm text-muted-foreground">{visibilityHelp(visibility)}</p>
        {visibility === 'link' && <p className="mt-1 text-sm text-foreground">Anyone with the client link can see all photos in this event. Create the client link above if you have not yet.</p>}
      </div>
      {(problem || error) && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{problem || error}</p>}
      <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save guest photo settings'}</Button>
    </form>
  )
}
