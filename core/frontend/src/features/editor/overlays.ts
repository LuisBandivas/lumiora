// Stickers and movable text. Items are data: position and size are fractions of the composition,
// so the preview and the export render the same arrangement at any pixel size.

export interface StickerPreset {
  id: string
  label: string
  /** Path data in a 24 x 24 box, drawn identically by SVG and by canvas Path2D. */
  path: string
  evenodd?: boolean
}

const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`

// Original shapes drawn for Ephemora.
export const stickerPresets: StickerPreset[] = [
  {
    id: 'heart',
    label: 'Heart',
    path: 'M12 21s-7.5-4.6-9.5-9.2C1 8 3.2 4.5 6.7 4.5c2 0 3.6 1.1 5.3 3 1.7-1.9 3.3-3 5.3-3 3.5 0 5.7 3.5 4.2 7.3C19.5 16.4 12 21 12 21z',
  },
  { id: 'star', label: 'Star', path: 'M12 2l2.9 6.6 7.1.7-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.3l7.1-.7L12 2z' },
  {
    id: 'sparkle',
    label: 'Sparkle',
    path: 'M12 2c.6 4.8 2.2 8.4 10 10-7.8 1.6-9.4 5.2-10 10-.6-4.8-2.2-8.4-10-10 7.8-1.6 9.4-5.2 10-10z',
  },
  { id: 'bolt', label: 'Bolt', path: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z' },
  {
    id: 'flower',
    label: 'Flower',
    path: [
      circle(12, 6.4, 3.8),
      circle(17.2, 10.2, 3.8),
      circle(15.2, 16.4, 3.8),
      circle(8.8, 16.4, 3.8),
      circle(6.8, 10.2, 3.8),
      circle(12, 12, 3.2),
    ].join(''),
  },
  {
    id: 'smile',
    label: 'Smile',
    path: `${circle(12, 12, 10)}${circle(8.6, 10, 1.5)}${circle(15.4, 10, 1.5)}M7.5 14.5c1 2.6 3 3.8 4.5 3.8s3.5-1.2 4.5-3.8c-1.4.9-2.9 1.3-4.5 1.3s-3.1-.4-4.5-1.3z`,
    evenodd: true,
  },
  // Added 2026-12-04 from common photobooth prop ideas (crowns, speech bubbles, rainbows, hearts and stars...).
  // Every shape is drawn from scratch as a single-colour silhouette in the same 24 x 24 box.
  { id: 'crown', label: 'Crown', path: 'M3 17 2 7l5 4 5-6 5 6 5-4-1 10zM3 19h18v2H3z' },
  { id: 'moon', label: 'Moon', path: 'M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7z' },
  {
    id: 'sun',
    label: 'Sun',
    path: `${circle(12, 12, 4.6)}M11 1.5h2V5h-2zM11 19h2v3.5h-2zM1.5 11H5v2H1.5zM19 11h3.5v2H19zM4.2 5.6l1.4-1.4 2.1 2.1-1.4 1.4zM19.8 5.6l-1.4-1.4-2.1 2.1 1.4 1.4zM4.2 18.4l1.4 1.4 2.1-2.1-1.4-1.4zM19.8 18.4l-1.4 1.4-2.1-2.1 1.4-1.4z`,
  },
  { id: 'cloud', label: 'Cloud', path: 'M7 19a5 5 0 0 1-.7-9.95A6.5 6.5 0 0 1 18.7 9.2 4.9 4.9 0 0 1 17.5 19z' },
  { id: 'bubble', label: 'Speech bubble', path: 'M5 3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-6.5L8 21.5V17H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z' },
  // Subpaths in one fill must not overlap with opposite winding, or the overlap is cut out; so the wings stop at the knot.
  { id: 'bow', label: 'Bow', path: 'M10 12 2.5 6.5v11zM14 12l7.5-5.5v11zM10 9.5h4v5h-4zM10.6 14.5 7.8 21.5h2.7L12 16zM13.4 14.5l2.8 7h-2.7L12 16z' },
  {
    id: 'balloon',
    label: 'Balloon',
    path: 'M12 2C8.1 2 5.5 5 5.5 8.8c0 4 3 7.2 6.5 7.2s6.5-3.2 6.5-7.2C18.5 5 15.9 2 12 2zM12 16l-1.7 2.2h3.4zM11.6 18.2c.5 1.8-.4 2.7.4 3.8h.9c-.9-1.1 0-2-.5-3.8z',
  },
  { id: 'rainbow', label: 'Rainbow', path: 'M2 18a10 10 0 0 1 20 0h-3a7 7 0 0 0-14 0zM7 18a5 5 0 0 1 10 0h-3a2 2 0 0 0-4 0z' },
  { id: 'music', label: 'Music note', path: 'M4 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM8 4v13h2V4zM12 15a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM16 2v13h2V2zM8 4.2V8.2l10-2.2V2z' },
  {
    id: 'camera',
    label: 'Camera',
    path: `M8.5 4.5 10 3h4l1.5 1.5H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z${circle(12, 12.5, 4.7)}${circle(12, 12.5, 2.3)}`,
    evenodd: true,
  },
  {
    id: 'paw',
    label: 'Paw print',
    path: `M12 12c-3 0-5.5 3-5.5 5.5 0 1.9 1.4 3 3 3 1 0 1.6-.4 2.5-.4s1.5.4 2.5.4c1.6 0 3-1.1 3-3 0-2.5-2.5-5.5-5.5-5.5z${circle(5.5, 10.5, 2)}${circle(9.5, 6.5, 2)}${circle(14.5, 6.5, 2)}${circle(18.5, 10.5, 2)}`,
  },
  { id: 'diamond', label: 'Diamond', path: 'M12 22 2 9l4-6h12l4 6zM12 18 7 9h10z', evenodd: true },
]

export const findSticker = (id: string) => stickerPresets.find((s) => s.id === id)

export interface OverlayColor {
  id: string
  label: string
  value: string
}

export const overlayColors: OverlayColor[] = [
  { id: 'ink', label: 'Black', value: '#16161a' },
  { id: 'white', label: 'White', value: '#ffffff' },
  { id: 'pink', label: 'Pink', value: '#e879a9' },
  { id: 'red', label: 'Red', value: '#e5484d' },
  { id: 'amber', label: 'Amber', value: '#f5a524' },
  { id: 'green', label: 'Green', value: '#3d9970' },
  { id: 'blue', label: 'Blue', value: '#2b2bd9' },
]

type Base = {
  id: string
  /** Center position as a fraction of composition width and height. */
  x: number
  y: number
  /** Sticker width or text height, in percent of composition width. */
  size: number
  rotation: number
  color: string
}

export type OverlayItem = Base & ({ kind: 'sticker'; stickerId: string } | { kind: 'image'; src: string; name: string } | { kind: 'text'; text: string; fontId: string })

export type OverlayPatch = Partial<Pick<Base, 'x' | 'y' | 'size' | 'rotation' | 'color'> & { text: string; fontId: string }>

export const SIZE_RANGE = { sticker: { min: 8, max: 60 }, image: { min: 8, max: 60 }, text: { min: 4, max: 16 } } as const
export const TEXT_MAX_LENGTH = 24
export const MAX_OVERLAYS = 20

/** How many more stickers or text items can be added. */
export const overlaysRemaining = (count: number) => Math.max(0, MAX_OVERLAYS - count)

let counter = 0
const nextId = () => `overlay-${Date.now().toString(36)}-${counter++}`

// New items are nudged so repeated additions do not stack exactly.
const spot = (count: number) => ({ x: 0.5 + ((count % 3) - 1) * 0.08, y: 0.35 + (count % 5) * 0.06 })

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

export const createSticker = (stickerId: string, count: number): OverlayItem => ({
  id: nextId(),
  kind: 'sticker',
  stickerId,
  ...spot(count),
  size: 18,
  rotation: 0,
  color: overlayColors[2].value,
})

export const createText = (color: string, count: number): OverlayItem => ({
  id: nextId(),
  kind: 'text',
  text: 'Your text',
  fontId: 'default',
  ...spot(count),
  size: 8,
  rotation: 0,
  color,
})

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** A photobooth-style date such as "03 DEC 2026", in the device's local time. Fixed English so it reads as a stamp. */
export const formatDateStamp = (date: Date) =>
  `${String(date.getDate()).padStart(2, '0')} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`

/** Today's date as an ordinary text item in the lower right, amber like a camera's burned-in date. It can be edited, moved or removed like any text. */
export const createDateStamp = (date: Date = new Date()): OverlayItem => ({
  id: nextId(),
  kind: 'text',
  text: formatDateStamp(date),
  fontId: 'sans',
  x: 0.78,
  y: 0.93,
  size: 4.5,
  rotation: 0,
  color: overlayColors.find((color) => color.id === 'amber')!.value,
})

export const createImageSticker =(src: string, name: string, count: number): OverlayItem => ({
  id: nextId(), kind: 'image', src, name, ...spot(count), size: 18, rotation: 0, color: '#ffffff',
})

export const overlayLabel = (item: OverlayItem) =>
  item.kind === 'sticker' ? `${findSticker(item.stickerId)?.label ?? 'Sticker'} sticker` : item.kind === 'image' ? `${item.name} sticker` : `Text: ${item.text}`
