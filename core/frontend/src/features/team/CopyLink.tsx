import { useState } from 'react'

/** Shows a link and a Copy button. If the clipboard is blocked, the link stays selectable so it can be copied by hand. */
export function CopyLink({ link, label }: { link: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input readOnly value={link} aria-label={label} onFocus={(event) => event.currentTarget.select()} className="gallery-input min-w-0 flex-1 text-sm" />
      <button type="button" onClick={() => void copy()} className="gallery-btn gallery-btn-primary">{state === 'copied' ? 'Copied' : 'Copy link'}</button>
      <span role="status" className="w-full text-sm text-muted">
        {state === 'copied' && 'Link copied.'}
        {state === 'failed' && 'Could not copy automatically. Select the link and copy it.'}
      </span>
    </div>
  )
}
