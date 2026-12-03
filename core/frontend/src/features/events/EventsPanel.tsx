import { useEffect, useRef, useState } from 'react'
import { EventFormDialog } from './EventFormDialog'
import { EventView } from './EventView'
import { createEvent, formatEventDate, listEvents, type BusinessEvent, type EventInput } from './eventsApi'
import { can } from '../../platform/workspaces/permissions'
import type { Workspace } from '../../platform/workspaces/workspacesApi'
import { Button } from '@/components/ui/button'

interface Props {
  workspace: Workspace
  userId: string
}

export function EventsPanel({ workspace, userId }: Props) {
  const manages = can(workspace.role, 'events.manage')
  const [events, setEvents] = useState<BusinessEvent[] | null>(null)
  const [error, setError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  // Going back to the list returns keyboard focus to the event that was open.
  const returnFocusId = useRef<string | null>(null)

  useEffect(() => {
    let active = true
    listEvents(workspace.id)
      .then((list) => { if (active) { setEvents(list); setError('') } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load events.') })
    return () => { active = false }
  }, [workspace.id, reloadTick])

  const reload = () => setReloadTick((tick) => tick + 1)

  const create = (input: EventInput) => {
    setBusy(true)
    setFormError('')
    createEvent(workspace.id, input)
      .then((id) => { setCreating(false); setOpenId(id); reload() })
      .catch((reason: unknown) => setFormError(reason instanceof Error ? reason.message : 'Could not create the event.'))
      .finally(() => setBusy(false))
  }

  const open = openId ? events?.find((event) => event.id === openId) : undefined
  if (open) {
    const back = () => { returnFocusId.current = open.id; setOpenId(null) }
    return <EventView key={open.id} event={open} workspace={workspace} userId={userId} onBack={back} onChanged={reload} />
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Events</h2>
        {manages && <Button type="button" onClick={() => { setFormError(''); setCreating(true) }}>New event</Button>}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">Each event has its own gallery. Operators save photos into an active event from the Export screen.</p>

      {error ? (
        <div role="alert" className="gallery-state gallery-state-compact mt-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button type="button" onClick={reload} className="mt-4">Try again</Button>
        </div>
      ) : events === null ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading events…</p>
        : events.length === 0 ? (
          <div className="gallery-state gallery-state-compact mt-4">
            <p className="text-lg">No events yet</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">{manages ? 'Create an event for each booking. Its gallery collects the photos from the booth.' : 'Owners and admins create events. Once one exists, it appears here.'}</p>
            {manages && <Button type="button" onClick={() => { setFormError(''); setCreating(true) }} className="mt-4">Create the first event</Button>}
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
            {events.map((event) => (
              <li key={event.id}>
                <button type="button" onClick={() => setOpenId(event.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-canvas"
                  ref={(node) => { if (node && returnFocusId.current === event.id) { returnFocusId.current = null; node.focus() } }}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{event.name}</span>
                    <span className="block text-sm text-muted-foreground">{[formatEventDate(event.event_date), event.client_name].filter(Boolean).join(' · ') || 'No date'}</span>
                  </span>
                  <span className={`rounded-full border px-3 py-1 text-xs ${event.status === 'archived' ? 'border-line text-muted-foreground' : 'border-primary text-ink'}`}>{event.status === 'archived' ? 'Archived' : 'Active'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

      {creating && <EventFormDialog title="New event" confirmLabel="Create event" busy={busy} error={formError} onSubmit={create} onClose={() => setCreating(false)} />}
    </div>
  )
}
