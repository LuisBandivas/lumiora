import { useEffect, useState, type ReactNode } from 'react'
import { FiChevronLeft, FiChevronRight, FiX } from 'react-icons/fi'
import { signedUrls } from './galleryApi'
import { Modal } from './Dialogs'

interface Props {
  title: string
  /** Defaults to "<title> details". */
  label?: string
  /** The private storage path of the full-size image. */
  pngPath: string
  /** Shown while the full image loads. */
  thumbUrl?: string
  /** Zero-based position and total, shown as "2 of 5" and used to disable the arrows at either end. */
  position?: number
  total?: number
  /** When given, the arrow buttons and the Left and Right keys step through the photos. */
  onStep?: (direction: -1 | 1) => void
  onClose: () => void
  /** Facts shown under the title (for example when and how large). */
  details?: ReactNode
  /** The actions and panels for this photo. They differ between My gallery and an event. */
  children?: ReactNode
}

/** The large-photo viewer used by My gallery and by event galleries. */
export function PhotoViewer({ title, label, pngPath, thumbUrl, position, total, onStep, onClose, details, children }: Props) {
  const [full, setFull] = useState<{ path: string; url: string } | null>(null)
  const fullUrl = full?.path === pngPath ? full.url : undefined

  useEffect(() => {
    let active = true
    void signedUrls([pngPath]).then((signed) => {
      const url = signed.get(pngPath)
      if (active && url) setFull({ path: pngPath, url })
    })
    return () => { active = false }
  }, [pngPath])

  useEffect(() => {
    if (!onStep) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
      if (event.key === 'ArrowLeft') onStep(-1)
      if (event.key === 'ArrowRight') onStep(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onStep])

  const counted = position !== undefined && total !== undefined

  return (
    <Modal label={label ?? `${title} details`} onClose={onClose} className="gallery-dialog-wide">
      <div className="gallery-viewer">
        <div className="gallery-viewer-stage">
          {thumbUrl && <img src={thumbUrl} alt="" aria-hidden="true" className="gallery-viewer-img gallery-viewer-placeholder" />}
          {fullUrl ? <img src={fullUrl} alt={title} className="gallery-viewer-img" /> : !thumbUrl && <span className="gallery-spinner" role="status" aria-label="Loading image" />}
          {onStep && <>
            <button type="button" aria-label="Previous image" disabled={!counted || position <= 0} onClick={() => onStep(-1)} className="gallery-viewer-nav left-3"><FiChevronLeft /></button>
            <button type="button" aria-label="Next image" disabled={!counted || position >= total - 1} onClick={() => onStep(1)} className="gallery-viewer-nav right-3"><FiChevronRight /></button>
          </>}
        </div>
        <aside className="gallery-viewer-side">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {counted && <p className="text-xs uppercase tracking-[.16em] text-muted-foreground">{position + 1} of {total}</p>}
              <h2 className="mt-1 wrap-break-word text-2xl">{title}</h2>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="gallery-icon-btn"><FiX /></button>
          </div>
          {details}
          {children}
        </aside>
      </div>
    </Modal>
  )
}
