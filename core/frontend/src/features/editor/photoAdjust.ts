/**
 * How one photo sits in its cell: zoomed in on top of the usual "cover" fit, and shifted within the part that overflows.
 * `x` and `y` run from -1 (left or top edge of the photo showing) through 0 (centred) to 1 (right or bottom edge).
 * Preview (CSS) and export (canvas) both derive their crop from these numbers, so they always show the same part.
 */
export interface PhotoAdjust {
  zoom: number
  x: number
  y: number
}

export const MIN_ZOOM = 1
export const MAX_ZOOM = 4

export const neutralAdjust: PhotoAdjust = { zoom: 1, x: 0, y: 0 }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function normalizeAdjust(adjust: Partial<PhotoAdjust> | null | undefined): PhotoAdjust {
  const number = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)
  return {
    zoom: clamp(number(adjust?.zoom, 1), MIN_ZOOM, MAX_ZOOM),
    x: clamp(number(adjust?.x, 0), -1, 1),
    y: clamp(number(adjust?.y, 0), -1, 1),
  }
}

export const isNeutral = (adjust: PhotoAdjust | null | undefined) => {
  const { zoom, x, y } = normalizeAdjust(adjust)
  return zoom === 1 && x === 0 && y === 0
}

/** The part of the source image that fills a cell, in source pixels. */
export function cropFor(sourceWidth: number, sourceHeight: number, cellWidth: number, cellHeight: number, adjust?: PhotoAdjust | null) {
  const { zoom, x, y } = normalizeAdjust(adjust)
  const scale = Math.max(cellWidth / sourceWidth, cellHeight / sourceHeight) * zoom
  const width = cellWidth / scale
  const height = cellHeight / scale
  return {
    x: ((sourceWidth - width) / 2) * (1 + x),
    y: ((sourceHeight - height) / 2) * (1 + y),
    width,
    height,
  }
}

/**
 * CSS for an `object-fit: cover` image that shows the same crop as `cropFor`. object-position places the cover window;
 * scaling about that same point zooms in without moving the window's anchor.
 */
export function adjustStyle(adjust?: PhotoAdjust | null) {
  const { zoom, x, y } = normalizeAdjust(adjust)
  const position = `${(x + 1) * 50}% ${(y + 1) * 50}%`
  return {
    objectPosition: position,
    transformOrigin: position,
    transform: zoom === 1 ? undefined : `scale(${zoom})`,
  }
}

/**
 * Moves the photo by a pointer drag of (dx, dy) CSS pixels inside a cell of the given size. Dragging right shows more of
 * the photo's left side, like sliding a print under a mat.
 */
export function panBy(adjust: PhotoAdjust | null | undefined, dx: number, dy: number, cell: { width: number; height: number }, source: { width: number; height: number }) {
  const current = normalizeAdjust(adjust)
  const scale = Math.max(cell.width / source.width, cell.height / source.height) * current.zoom
  const overflowX = source.width * scale - cell.width
  const overflowY = source.height * scale - cell.height
  return normalizeAdjust({
    ...current,
    x: overflowX > 0.5 ? current.x - (2 * dx) / overflowX : current.x,
    y: overflowY > 0.5 ? current.y - (2 * dy) / overflowY : current.y,
  })
}

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

export function align(adjust: PhotoAdjust | null | undefined, to: Alignment): PhotoAdjust {
  const current = normalizeAdjust(adjust)
  if (to === 'left' || to === 'center' || to === 'right') return { ...current, x: to === 'left' ? -1 : to === 'right' ? 1 : 0 }
  return { ...current, y: to === 'top' ? -1 : to === 'bottom' ? 1 : 0 }
}
