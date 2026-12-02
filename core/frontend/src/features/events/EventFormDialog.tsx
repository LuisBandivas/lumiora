import { useState, type FormEvent } from 'react'
import { Modal } from '../gallery/Dialogs'
import type { EventInput } from './eventsApi'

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
  const valid = name.trim().length > 0

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (valid) onSubmit({ name: name.trim(), date: date || null, clientName: client.trim() || null })
  }

  return (
    <Modal label={title} onClose={onClose} className="gallery-dialog-narrow">
      <form onSubmit={submit} className="p-6">
        <h2 className="text-2xl">{title}</h2>
        <label className="mt-4 block text-sm font-medium">Event name
          <input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required className="gallery-input mt-1 w-full" />
        </label>
        <label className="mt-3 block text-sm font-medium">Date <span className="font-normal text-muted">(optional)</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="gallery-input mt-1 w-full" />
        </label>
        <label className="mt-3 block text-sm font-medium">Client name <span className="font-normal text-muted">(optional, internal)</span>
          <input value={client} onChange={(event) => setClient(event.target.value)} maxLength={80} className="gallery-input mt-1 w-full" />
        </label>
        <p className="mt-2 text-xs text-muted">The event name is the title clients see on a shared link. The date and client name stay inside your workspace.</p>
        {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="gallery-btn">Cancel</button>
          <button type="submit" disabled={!valid || busy} className="gallery-btn gallery-btn-primary">{busy ? 'Saving…' : confirmLabel}</button>
        </div>
      </form>
    </Modal>
  )
}
