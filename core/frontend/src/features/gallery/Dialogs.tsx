import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/** Native modal <dialog>: focus trap, Escape and inert background come from the browser. */
export function Modal({ label, onClose, children, className = '' }: { label: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`gallery-dialog ${className}`}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >{children}</dialog>
  )
}

export function PromptDialog({ title, description, initial = '', confirmLabel, expected, onSubmit, onClose }: {
  title: string; description?: string; initial?: string; confirmLabel: string; expected?: string; onSubmit: (value: string) => void; onClose: () => void
}) {
  const [value, setValue] = useState(initial)
  const trimmed = value.trim()
  const valid = expected ? trimmed === expected : trimmed.length > 0 && trimmed.length <= 60
  return (
    <Modal label={title} onClose={onClose} className="gallery-dialog-narrow">
      <form method="dialog" onSubmit={(event) => { event.preventDefault(); if (valid) onSubmit(trimmed) }} className="p-6">
        <h2 className="text-2xl">{title}</h2>
        {description && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>}
        <Input autoFocus value={value} onChange={(event) => setValue(event.target.value)} maxLength={expected ? undefined : 60} aria-label={title} className="mt-5 w-full" />
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!valid}>{confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  )
}

export function ConfirmDialog({ title, description, confirmLabel, danger, onConfirm, onClose }: {
  title: string; description: string; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void
}) {
  return (
    <Modal label={title} onClose={onClose} className="gallery-dialog-narrow">
      <div className="p-6">
        <h2 className="text-2xl">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" type="button" autoFocus onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'destructive' : 'default'} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  )
}
