import { useEffect, useState } from 'react'
import { FiChevronLeft, FiChevronRight, FiX, FiTrash2, FiDownload, FiShare2 } from 'react-icons/fi'
import { signedUrls, type GalleryCreation, type GalleryFolderSummary, type GalleryShare } from './galleryApi'
import { Modal } from './Dialogs'
import { SharePanel } from './SharePanel'

interface Props {
  item: GalleryCreation
  position: number
  total: number
  folders: GalleryFolderSummary[]
  thumbUrl?: string
  share?: GalleryShare
  busy: boolean
  onClose: () => void
  onStep: (direction: -1 | 1) => void
  onDownload: () => void
  onMove: (folderId: string | null) => void
  onDelete: () => void
  onShare: () => void
  onStopSharing: (token: string) => void
}

const formatDate = (value: string) => new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
const formatSize = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

export function CreationViewer({ item, position, total, folders, thumbUrl, share, busy, onClose, onStep, onDownload, onMove, onDelete, onShare, onStopSharing }: Props) {
  const [full, setFull] = useState<{ path: string; url: string } | null>(null)
  const fullUrl = full?.path === item.png_path ? full.url : undefined

  useEffect(() => {
    let active = true
    void signedUrls([item.png_path]).then((signed) => {
      const url = signed.get(item.png_path)
      if (active && url) setFull({ path: item.png_path, url })
    })
    return () => { active = false }
  }, [item.png_path])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
      if (event.key === 'ArrowLeft') onStep(-1)
      if (event.key === 'ArrowRight') onStep(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onStep])

  return (
    <Modal label={`${item.title} details`} onClose={onClose} className="gallery-dialog-wide">
      <div className="gallery-viewer">
        <div className="gallery-viewer-stage">
          {thumbUrl && <img src={thumbUrl} alt="" aria-hidden="true" className="gallery-viewer-img gallery-viewer-placeholder" />}
          {fullUrl ? <img src={fullUrl} alt={item.title} className="gallery-viewer-img" /> : !thumbUrl && <span className="gallery-spinner" role="status" aria-label="Loading image" />}
          <button type="button" aria-label="Previous image" disabled={position <= 0} onClick={() => onStep(-1)} className="gallery-viewer-nav left-3"><FiChevronLeft /></button>
          <button type="button" aria-label="Next image" disabled={position >= total - 1} onClick={() => onStep(1)} className="gallery-viewer-nav right-3"><FiChevronRight /></button>
        </div>
        <aside className="gallery-viewer-side">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[.16em] text-muted">{position + 1} of {total}</p>
              <h2 className="mt-1 wrap-break-word text-2xl">{item.title}</h2>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="gallery-icon-btn"><FiX /></button>
          </div>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Saved</dt><dd>{formatDate(item.created_at)}</dd>
            <dt className="text-muted">Size</dt><dd>{formatSize(item.png_bytes)}</dd>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={onDownload} className="gallery-btn gallery-btn-primary"><FiDownload aria-hidden="true" /> Download</button>
            <button type="button" disabled={busy || !!share} onClick={onShare} className="gallery-btn"><FiShare2 aria-hidden="true" /> {share ? 'Shared' : 'Share'}</button>
            <button type="button" disabled={busy} onClick={onDelete} aria-label="Delete image" title="Delete image" className="gallery-btn gallery-btn-danger-quiet"><FiTrash2 aria-hidden="true" /></button>
          </div>
          <label className="mt-5 block text-sm text-muted">Folder
            <select disabled={busy} value={item.folder_id ?? ''} onChange={(event) => onMove(event.target.value || null)} className="gallery-input mt-1 block w-full">
              <option value="">Unfiled</option>
              {folders.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>
          {share && <SharePanel token={share.token} label="image" onStop={() => onStopSharing(share.token)} />}
        </aside>
      </div>
    </Modal>
  )
}
