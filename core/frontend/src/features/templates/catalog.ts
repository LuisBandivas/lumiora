import { DEFAULT_LAYOUT, aspectFor, type Layout } from './layout'

export type CategoryId = 'photostrips' | 'single' | 'frames' | 'duet' | 'create'

export interface Category {
  id: CategoryId
  label: string
}

export interface Template {
  id: string
  name: string
  category: CategoryId
  photoCount: number
  columns: number
  layout: Layout
  /** Photo cell shape, width / height. */
  cellRatio: number
  /** Export aspect ratio (width / height), derived from the layout and the photo shape. */
  aspect: number
  /** Starting appearance. The person's own edits override these without changing geometry. */
  defaults: { frameId: string; filterId: string }
  /** Made by two signed-in people, one half each, through a shared link (see features/duet). */
  duet: boolean
}

export const categories: Category[] = [
  { id: 'photostrips', label: 'Photostrips' },
  { id: 'single', label: 'Single Photo' },
  { id: 'frames', label: 'Frames' },
  { id: 'duet', label: 'Duet' },
  { id: 'create', label: 'Create Your Own' },
]

interface Definition {
  id: string
  name: string
  category: CategoryId
  photoCount: number
  columns?: number
  /** Photo cell shape, width / height. */
  cellRatio?: number
  layout?: Partial<Layout>
  frameId?: string
  filterId?: string
  duet?: boolean
}

function define(d: Definition): Template {
  const columns = d.columns ?? 1
  const layout = { ...DEFAULT_LAYOUT, ...d.layout }
  const cellRatio = d.cellRatio ?? 1.125
  return {
    id: d.id,
    name: d.name,
    category: d.category,
    photoCount: d.photoCount,
    columns,
    layout,
    cellRatio,
    aspect: aspectFor(columns, d.photoCount, cellRatio, layout),
    defaults: { frameId: d.frameId ?? 'white', filterId: d.filterId ?? 'original' },
    duet: d.duet ?? false,
  }
}

// First-release catalog. Template IDs are stable because they appear in the selection URL.
export const templates: Template[] = [
  define({ id: '2-cut', name: '2-cut strip', category: 'photostrips', photoCount: 2 }),
  define({ id: '3-cut', name: '3-cut strip', category: 'photostrips', photoCount: 3 }),
  define({ id: '4-cut', name: '4-cut strip', category: 'photostrips', photoCount: 4 }),
  // Added 2026-12-04 from common photobooth formats: the long 2x8 "jumbo" strip, and wide strips for 6x4 prints.
  define({ id: 'jumbo-strip', name: 'Jumbo strip', category: 'photostrips', photoCount: 5, layout: { padding: 6, gap: 2.5, captionHeight: 7 } }),
  define({ id: 'wide-3', name: 'Wide 3-cut', category: 'photostrips', photoCount: 3, columns: 3, cellRatio: 0.8 }),
  define({ id: 'wide-4', name: 'Wide 4-cut', category: 'photostrips', photoCount: 4, columns: 4, cellRatio: 0.62, layout: { padding: 4, gap: 2, captionHeight: 7 } }),

  define({ id: 'portrait', name: 'Portrait', category: 'single', photoCount: 1, cellRatio: 0.75, layout: { padding: 6, captionHeight: 10 } }),
  define({ id: 'square', name: 'Square', category: 'single', photoCount: 1, cellRatio: 1, layout: { padding: 6, captionHeight: 10 } }),
  define({
    id: 'instant-film',
    name: 'Instant film',
    category: 'single',
    photoCount: 1,
    cellRatio: 1,
    layout: { padding: 7, captionHeight: 22, captionFont: 7 },
    frameId: 'cream',
    filterId: 'vintage',
  }),
  define({ id: 'postcard', name: 'Postcard', category: 'single', photoCount: 1, cellRatio: 1.5, layout: { padding: 4, captionHeight: 9 } }),
  define({ id: 'landscape', name: 'Landscape', category: 'single', photoCount: 1, cellRatio: 4 / 3, layout: { padding: 5, captionHeight: 9 } }),
  define({ id: 'widescreen', name: 'Widescreen', category: 'single', photoCount: 1, cellRatio: 16 / 9, layout: { padding: 4, captionHeight: 8 } }),
  define({ id: 'story', name: 'Story', category: 'single', photoCount: 1, cellRatio: 9 / 16, layout: { padding: 5, captionHeight: 8 } }),

  define({ id: 'minimal-white', name: 'Minimal white', category: 'frames', photoCount: 3, layout: { padding: 7, gap: 4 } }),
  define({ id: 'film-noir', name: 'Film noir', category: 'frames', photoCount: 3, frameId: 'black', filterId: 'mono' }),
  define({ id: 'pastel-duo', name: 'Pastel duo', category: 'frames', photoCount: 2, frameId: 'pink', filterId: 'pastel', layout: { padding: 8, gap: 4 } }),
  define({ id: 'retro-grid', name: 'Retro grid', category: 'frames', photoCount: 4, columns: 2, cellRatio: 1, frameId: 'cream', filterId: 'vintage' }),
  define({ id: 'sky-quad', name: 'Sky quad', category: 'frames', photoCount: 4, columns: 2, cellRatio: 1, frameId: 'sky', layout: { padding: 6, gap: 4 } }),
  define({ id: 'sage-pair', name: 'Sage pair', category: 'frames', photoCount: 2, columns: 2, cellRatio: 0.8, frameId: 'sage', filterId: 'warm', layout: { padding: 6, captionHeight: 12 } }),
  define({ id: 'instant-duo', name: 'Instant duo', category: 'frames', photoCount: 2, cellRatio: 1, frameId: 'cream', filterId: 'faded', layout: { padding: 7, gap: 4, captionHeight: 18, captionFont: 7 } }),
  define({ id: 'postcard-duo', name: 'Postcard duo', category: 'frames', photoCount: 2, cellRatio: 1.5, layout: { padding: 4, gap: 3, captionHeight: 9 } }),
  define({ id: 'side-by-side', name: 'Side by side', category: 'frames', photoCount: 2, columns: 2, cellRatio: 4 / 3, frameId: 'butter', filterId: 'golden' }),
  define({ id: 'memory-strip', name: 'Memory strip', category: 'frames', photoCount: 3, frameId: 'terracotta', filterId: 'matte', layout: { padding: 6, captionHeight: 16, captionFont: 6 } }),
  define({ id: 'contact-sheet', name: 'Contact sheet', category: 'frames', photoCount: 6, columns: 3, cellRatio: 1, frameId: 'midnight', filterId: 'silver', layout: { gap: 2 } }),
  define({ id: 'nine-up', name: 'Nine-up', category: 'frames', photoCount: 9, columns: 3, cellRatio: 1, frameId: 'lilac', filterId: 'bright', layout: { gap: 2 } }),

  // Two people, one photo each (needs sign-in): the first person fills slot 0, their partner slot 1. Every id here is
  // also listed in the duet-frame Edge Function, which refuses any other template.
  define({ id: 'duet-frame', name: 'Duet frame', category: 'duet', photoCount: 2, columns: 2, cellRatio: 0.8, frameId: 'pink', filterId: 'warm', layout: { padding: 7, gap: 3, captionHeight: 12 }, duet: true }),
  define({ id: 'duet-stack', name: 'Stacked duet', category: 'duet', photoCount: 2, frameId: 'cream', layout: { padding: 6, gap: 3, captionHeight: 12 }, duet: true }),
  define({ id: 'duet-instant', name: 'Instant duet', category: 'duet', photoCount: 2, cellRatio: 1, frameId: 'white', filterId: 'faded', layout: { padding: 7, gap: 4, captionHeight: 18, captionFont: 7 }, duet: true }),
  define({ id: 'duet-postcard', name: 'Postcard duet', category: 'duet', photoCount: 2, cellRatio: 1.5, frameId: 'sky', filterId: 'bright', layout: { padding: 4, gap: 3, captionHeight: 9 }, duet: true }),
  define({ id: 'duet-noir', name: 'Noir duet', category: 'duet', photoCount: 2, columns: 2, cellRatio: 0.8, frameId: 'black', filterId: 'mono', layout: { padding: 6, gap: 3, captionHeight: 12 }, duet: true }),
  define({ id: 'duet-golden', name: 'Golden hour duet', category: 'duet', photoCount: 2, columns: 2, cellRatio: 4 / 3, frameId: 'butter', filterId: 'golden', layout: { padding: 5, gap: 3, captionHeight: 10 }, duet: true }),

  define({ id: 'blank-1', name: 'Blank · 1 photo', category: 'create', photoCount: 1, cellRatio: 1 }),
  define({ id: 'blank-2', name: 'Blank · 2 photos', category: 'create', photoCount: 2, columns: 2, cellRatio: 1 }),
  define({ id: 'blank-3', name: 'Blank · 3 photos', category: 'create', photoCount: 3 }),
  define({ id: 'blank-4', name: 'Blank · 4 photos', category: 'create', photoCount: 4, columns: 2, cellRatio: 1 }),
  define({ id: 'blank-6', name: 'Blank · 6 photos', category: 'create', photoCount: 6, columns: 2, cellRatio: 1 }),
]

export const templatesIn = (category: CategoryId) => templates.filter((t) => t.category === category)

export const findTemplate = (id: string | null) => templates.find((t) => t.id === id)

export const findCategory = (id: string | null) => categories.find((c) => c.id === id)

export const photoCountLabel = (n: number) => (n === 1 ? '1 photo' : `${n} photos`)

/** Names such as "Blank · 2 photos" already carry the count; others, such as "2-cut strip", do not. */
export const nameShowsCount = (t: Pick<Template, 'name' | 'photoCount'>) => t.name.includes(photoCountLabel(t.photoCount))

/** A name with the photo count exactly once. */
export const templateSummary = (t: Pick<Template, 'name' | 'photoCount'>) =>
  nameShowsCount(t) ? t.name : `${t.name} · ${photoCountLabel(t.photoCount)}`
