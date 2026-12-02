import { FiTrash2, FiDownload, FiShare2 } from 'react-icons/fi'
import type { GalleryCreation, GalleryFolderSummary, GalleryShare } from './galleryApi'
import { PhotoViewer } from './PhotoViewer'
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

/** The viewer for a photo in My gallery: the shared viewer plus move, share and delete. */
export function CreationViewer({ item, position, total, folders, thumbUrl, share, busy, onClose, onStep, onDownload, onMove, onDelete, onShare, onStopSharing }: Props) {
  return (
    <PhotoViewer
      title={item.title} pngPath={item.png_path} thumbUrl={thumbUrl} position={position} total={total} onStep={onStep} onClose={onClose}
      details={
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">Saved</dt><dd>{formatDate(item.created_at)}</dd>
          <dt className="text-muted">Size</dt><dd>{formatSize(item.png_bytes)}</dd>
        </dl>
      }
    >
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
    </PhotoViewer>
  )
}
