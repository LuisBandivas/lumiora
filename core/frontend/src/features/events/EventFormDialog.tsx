import { useState, type FormEvent } from 'react'
import { Modal } from '../gallery/Dialogs'
import type { EventInput } from './eventsApi'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'

interface Props {
  title: string
  confirmLabel: string
  initial?: EventInput
  busy: boolean
  error: string
  onSubmit: (input: EventInput) => void
  onClose: () => void
}

/** Name, optional date and optional client name. The client name is internal and is never shown on client links. */
export function EventFormDialog({ title, confirmLabel, initial, busy, error, onSubmit, onClose }: Props) {
  const [name, setName] = useState(initial?.name ?? '')
  const [date, setDate] = useState(initial?.date ?? '')
  const [client, setClient] = useState(initial?.clientName ?? '')
  const [message, setMessage] = useState(initial?.welcomeMessage ?? '')
  const valid = name.trim().length > 0
  // The welcome message belongs to an existing event's client link, so it is offered only when editing.
  const editing = initial !== undefined

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (valid) onSubmit({ name: name.trim(), date: date || null, clientName: client.trim() || null, ...(editing ? { welcomeMessage: message.trim() || null } : {}) })
  }

  return (
    <Modal label={title} onClose={onClose} className="gallery-dialog-narrow">
      <form onSubmit={submit} className="p-6">
        <h2 className="text-2xl">{title}</h2>
        <label className="mt-4 block text-sm font-medium">Event name
          <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required className="mt-1 w-full" />
        </label>
        <label className="mt-3 block text-sm font-medium">Date <span className="font-normal text-muted-foreground">(optional)</span>
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 w-full" />
        </label>
        <label className="mt-3 block text-sm font-medium">Client name <span className="font-normal text-muted-foreground">(optional, internal)</span>
          <Input value={client} onChange={(event) => setClient(event.target.value)} maxLength={80} className="mt-1 w-full" />
        </label>
        {editing && (
          <>
            <label className="mt-3 block text-sm font-medium">Welcome message for this event
              <Textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={200} rows={2} placeholder="Optional" className="mt-1 w-full" />
            </label>
            <p className="mt-1 text-sm text-muted-foreground">Shown on this event&apos;s client link. It replaces the workspace welcome message; leave it empty to use that one.</p>
          </>
        )}
        <p className="mt-2 text-sm text-muted-foreground">The event name is the title clients see on a shared link. The date and client name stay inside your workspace.</p>
        {error && <p role="alert" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!valid || busy}>{busy ? 'Saving…' : confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  )
}
