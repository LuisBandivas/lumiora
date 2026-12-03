import { useEffect, useId, useRef, useState, type DragEvent } from 'react'
import { LuImagePlus } from 'react-icons/lu'
import { acceptAttribute, readImageFile } from './readImageFile'
import { createUploadBatch } from './uploadBatch'

interface Props {
  targetLabel: string
  /** Receives validated object URLs; returns how many were placed. */
  onFiles: (urls: string[]) => number
}

export function UploadPanel({ targetLabel, onFiles }: Props) {
  const inputId = useId()
  const [errors, setErrors] = useState<string[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [batch] = useState(() => createUploadBatch(readImageFile, URL.revokeObjectURL))
  const onFilesRef = useRef(onFiles)
  useEffect(() => { onFilesRef.current = onFiles }, [onFiles])
  useEffect(() => () => batch.cancel(), [batch])

  const handle = async (files: File[]) => {
    if (files.length === 0 || reading) return
    setReading(true)
    const results = await batch.read(files)
    if (!results) return
    const urls = results.flatMap((r) => ('url' in r ? [r.url] : []))
    const problems = results.flatMap((r) => ('error' in r ? [r.error] : []))
    setWarnings(results.flatMap((r) => ('warning' in r && r.warning ? [r.warning] : [])))
    if (urls.length > 0) {
      const placed = onFilesRef.current(urls)
      if (placed < urls.length) problems.push('Some photos were skipped because every slot is filled.')
    }
    setErrors(problems)
    setReading(false)
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    void handle(Array.from(event.dataTransfer.files))
  }

  return (
    <div aria-busy={reading}>
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`group mx-auto flex aspect-[4/3] w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors focus-within:ring-[3px] focus-within:ring-ring/35 ${
          dragging ? 'border-primary bg-blush/50' : 'border-input bg-muted/60 hover:border-primary/50 hover:bg-blush/30'
        }`}
      >
        <span aria-hidden="true" className="mb-4 grid size-14 place-items-center rounded-full bg-card text-primary shadow-card transition-transform group-hover:-translate-y-0.5">
          <LuImagePlus className="size-6" />
        </span>
        <span className="font-serif text-2xl font-medium">Choose photos from this device</span>
        <span className="mt-1 max-w-sm text-sm text-muted-foreground">
          or drop them here. They fill {targetLabel} first. JPEG, PNG or WebP, up to 15 MB each.
        </span>
        <span className="mt-5 inline-flex h-10 items-center rounded-full bg-foreground px-5 text-sm font-medium text-background">
          {reading ? 'Reading…' : 'Browse files'}
        </span>
        <input
          id={inputId}
          type="file"
          multiple
          disabled={reading}
          accept={acceptAttribute}
          className="sr-only"
          onChange={(e) => {
            void handle(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
      </label>
      <p role="status" className="mt-2 text-center text-sm text-muted-foreground">
        {reading ? 'Reading photos. Wait before adding more; the selected slot is filled when reading finishes.' : ''}
      </p>
      {warnings.length > 0 && (
        <div role="status" className="mt-2 flex flex-col gap-1 rounded-xl border border-input bg-muted/60 px-4 py-3 text-center text-sm text-foreground">
          {warnings.map((message) => <p key={message}>{message}</p>)}
        </div>
      )}
      <div role="alert" className="mt-3 min-h-6 text-center text-sm text-destructive">
        {errors.map((message) => (
          <p key={message}>{message}</p>
        ))}
      </div>
    </div>
  )
}
