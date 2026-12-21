import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { MAX_ZOOM, MIN_ZOOM, normalizeAdjust, panBy, type PhotoAdjust } from './photoAdjust'

export interface PhotoControls {
  selectedIndex: number | null
  onSelect: (index: number | null) => void
  onAdjust: (index: number, adjust: PhotoAdjust | null) => void
}

interface Props {
  index: number
  adjust: PhotoAdjust | null
  controls?: PhotoControls
  /** Whether the cell holds a photo; empty cells are not adjustable. */
  filled: boolean
  background: string
  /** Corner radius (CSS length) when the frame style rounds photos. */
  radius?: string
  children: ReactNode
}

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))

/** The natural size of the photo or clip inside the cell, needed to turn pointer pixels into a position. */
function mediaSize(cell: HTMLElement) {
  const media = cell.querySelector('img, video')
  if (media instanceof HTMLImageElement && media.naturalWidth) return { width: media.naturalWidth, height: media.naturalHeight }
  if (media instanceof HTMLVideoElement && media.videoWidth) return { width: media.videoWidth, height: media.videoHeight }
  return null
}

/**
 * One photo cell. With `controls`, the photo is dragged to reposition it, pinched (or Ctrl + wheel) to zoom, and moved
 * with the arrow keys and + / - once focused. Every change goes through `onAdjust`, so it is undoable like other edits.
 */
export function AdjustablePhoto({ index, adjust, controls, filled, background, radius, children }: Props) {
  const cellRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ adjust: PhotoAdjust; distance: number } | null>(null)
  // The newest position, including changes a gesture made that have not come back through props yet.
  const latest = useRef(adjust)
  useEffect(() => {
    latest.current = adjust
  }, [adjust])
  const active = Boolean(controls && filled)
  const selected = active && controls?.selectedIndex === index

  const apply = (next: PhotoAdjust) => {
    gesture.current = gesture.current ? { ...gesture.current, adjust: next } : null
    latest.current = next
    controls?.onAdjust(index, next)
  }

  // Wheel zoom needs a non-passive listener so the page does not scroll at the same time.
  useEffect(() => {
    const cell = cellRef.current
    if (!cell || !active) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const current = normalizeAdjust(latest.current)
      const next = { ...current, zoom: clampZoom(current.zoom * Math.exp(-event.deltaY * 0.002)) }
      latest.current = next
      controls?.onAdjust(index, next)
    }
    cell.addEventListener('wheel', onWheel, { passive: false })
    return () => cell.removeEventListener('wheel', onWheel)
  }, [active, controls, index])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!active || !controls) return
    controls.onSelect(index)
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    gesture.current = { adjust: normalizeAdjust(latest.current), distance: spread() }
  }

  const spread = () => {
    const [a, b] = [...pointers.current.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId)
    const cell = cellRef.current
    if (!previous || !gesture.current || !cell) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size >= 2) {
      const distance = spread()
      if (gesture.current.distance > 0) {
        apply({ ...gesture.current.adjust, zoom: clampZoom(gesture.current.adjust.zoom * (distance / gesture.current.distance)) })
      }
      gesture.current = { adjust: normalizeAdjust(latest.current), distance }
      return
    }
    const source = mediaSize(cell)
    if (!source) return
    const rect = cell.getBoundingClientRect()
    apply(panBy(gesture.current.adjust, event.clientX - previous.x, event.clientY - previous.y, rect, source))
  }

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    gesture.current = pointers.current.size ? { adjust: normalizeAdjust(latest.current), distance: spread() } : null
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!active || !controls) return
    const current = normalizeAdjust(latest.current)
    const step = event.shiftKey ? 0.25 : 0.05
    const moves: Record<string, Partial<PhotoAdjust>> = {
      ArrowLeft: { x: current.x - step },
      ArrowRight: { x: current.x + step },
      ArrowUp: { y: current.y - step },
      ArrowDown: { y: current.y + step },
      '+': { zoom: clampZoom(current.zoom + 0.1) },
      '=': { zoom: clampZoom(current.zoom + 0.1) },
      '-': { zoom: clampZoom(current.zoom - 0.1) },
      '0': { zoom: 1, x: 0, y: 0 },
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    apply(normalizeAdjust({ ...current, ...move }))
  }

  return (
    <div
      ref={cellRef}
      role={active ? 'button' : undefined}
      tabIndex={active ? 0 : undefined}
      aria-pressed={active ? selected : undefined}
      aria-label={active ? `Photo ${index + 1}. Drag or use arrow keys to reposition, pinch or + and - to zoom, 0 to reset.` : undefined}
      onFocus={() => active && controls?.onSelect(index)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown}
      className={`relative min-h-0 overflow-hidden ${active ? 'cursor-grab touch-none outline-none active:cursor-grabbing' : ''}`}
      style={{ background, borderRadius: radius }}
    >
      {children}
      {selected && <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 0 2px var(--color-accent)', borderRadius: radius }} />}
    </div>
  )
}
