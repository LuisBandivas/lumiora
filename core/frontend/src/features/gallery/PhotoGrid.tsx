import { FiLink } from 'react-icons/fi'
import type { GalleryCreation } from './galleryApi'

interface Props {
  items: GalleryCreation[]
  /** The signed thumbnail address for a storage path, if it is known yet. */
  urlFor: (path: string) => string | undefined
  onOpen: (item: GalleryCreation) => void
  /** Marks photos that have a share link. */
  isShared?: (item: GalleryCreation) => boolean
}

/** The thumbnail grid used by My gallery and by event galleries. Each tile opens its photo. */
export function PhotoGrid({ items, urlFor, onOpen, isShared }: Props) {
  return (
    <ul className="gallery-grid">
      {items.map((item) => {
        const url = urlFor(item.thumbnail_path)
        return (
          <li key={item.id}>
            <button type="button" onClick={() => onOpen(item)} className="gallery-tile" aria-label={`Open ${item.title}`}>
              {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <span className="gallery-skeleton absolute inset-0" />}
              {isShared?.(item) && <span className="gallery-badge" aria-label="Shared"><FiLink aria-hidden="true" /></span>}
              <span className="gallery-tile-overlay"><span className="truncate">{item.title}</span></span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
