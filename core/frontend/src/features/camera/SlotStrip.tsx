import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { LuGripVertical, LuX } from 'react-icons/lu'
import { framePresets, placeholderBackground } from '../editor/presets'
import type { Template } from '../templates/catalog'
import { gridOf } from '../templates/layout'
import type { PhotoSession } from './usePhotoSession'
import { pauseOnDroppedFrames, pauseOnSustainedStall } from './useMotionPlayback'

interface Props {
  template: Template
  session: PhotoSession
  playing: boolean
  onPlaybackFailure: () => void
}

/** A photo being carried: where it started, where the pointer is, and which slot it would land on. */
interface Drag {
  from: number
  x: number
  y: number
  width: number
  height: number
  offsetX: number
  offsetY: number
  over: number | null
}

const DRAG_THRESHOLD = 6

const slotUnder = (x: number, y: number) => {
  const element = document.elementFromPoint(x, y)?.closest('[data-slot-index]')
  return element instanceof HTMLElement ? Number(element.dataset.slotIndex) : null
}

// Shows the template's slots, laid out like the final composition, filled with local photos.
// Selecting a slot targets it for retake or replace; dragging a photo onto another slot swaps them.
export function SlotStrip({ template, session, playing, onPlaybackFailure }: Props) {
  const { layout } = template
  const { columns, rows } = gridOf(template.columns, template.photoCount)
  const frame = framePresets.find((f) => f.id === template.defaults.frameId) ?? framePresets[0]
  const [drag, setDrag] = useState<Drag | null>(null)
  // Pointer down on a photo; it only becomes a drag once the pointer has travelled a few pixels, so taps still select.
  const pending = useRef<{ index: number; startX: number; startY: number; rect: DOMRect } | null>(null)
  const justDragged = useRef(false)

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    if (!session.slots[index] || session.locked.includes(index) || (event.pointerType === 'mouse' && event.button !== 0)) return
    pending.current = { index, startX: event.clientX, startY: event.clientY, rect: event.currentTarget.getBoundingClientRect() }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = pending.current
    if (!start) return
    if (!drag && Math.hypot(event.clientX - start.startX, event.clientY - start.startY) < DRAG_THRESHOLD) return
    const over = slotUnder(event.clientX, event.clientY)
    setDrag({
      from: start.index,
      x: event.clientX,
      y: event.clientY,
      width: start.rect.width,
      height: start.rect.height,
      offsetX: start.startX - start.rect.left,
      offsetY: start.startY - start.rect.top,
      over: over === start.index ? null : over,
    })
  }

  const finish = (event: PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const start = pending.current
    pending.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (!start || !drag) return
    justDragged.current = true
    // The click that follows pointerup would otherwise select a slot the person was only passing over.
    setTimeout(() => { justDragged.current = false }, 0)
    const target = cancelled ? null : slotUnder(event.clientX, event.clientY)
    setDrag(null)
    if (target !== null && target !== start.index) session.swap(start.index, target)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!event.altKey || !session.slots[index] || session.locked.includes(index)) return
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0
    if (!step) return
    event.preventDefault()
    session.swap(index, index + step)
  }

  const draggedUrl = drag ? session.slots[drag.from] : null

  return (
    <>
      <div
        role="group"
        aria-label={`${template.name} photo slots`}
        className="relative overflow-hidden rounded-sm shadow-lift ring-1 ring-black/5"
        style={{
          width: `min(100%, calc(clamp(14rem, 50vh, 28rem) * ${template.aspect}))`,
          aspectRatio: String(template.aspect),
          background: frame.background,
          containerType: 'inline-size',
        }}
      >
        <div
          className="flex size-full flex-col"
          style={{ padding: `${layout.padding}cqw`, paddingTop: `${layout.padding + (layout.header ?? 0)}cqw`, gap: `${layout.gap}cqw` }}
        >
          <div
            className="grid min-h-0 flex-1"
            style={{
              gap: `${layout.gap}cqw`,
              gridTemplateColumns: `repeat(${columns}, 1fr)`,
              gridTemplateRows: `repeat(${rows}, 1fr)`,
            }}
          >
            {session.slots.map((url, i) => {
              const selected = i === session.active && !session.locked.includes(i)
              const isLocked = session.locked.includes(i)
              const lifted = drag?.from === i
              const target = drag?.over === i
              return (
                <div key={i} data-slot-index={i} className="relative min-h-0">
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={isLocked ? `Photo ${i + 1}, ${url ? 'their half' : 'kept for your partner'}` : `Photo ${i + 1}, ${url ? 'filled' : 'empty'}${selected ? ', selected' : ''}`}
                    aria-keyshortcuts={url ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
                    title={url ? 'Drag to reorder, or Alt + arrow keys' : undefined}
                    onClick={() => { if (!justDragged.current && !isLocked) session.select(i) }}
                    onPointerDown={(event) => onPointerDown(event, i)}
                    onPointerMove={onPointerMove}
                    onPointerUp={(event) => finish(event, false)}
                    onPointerCancel={(event) => finish(event, true)}
                    onKeyDown={(event) => onKeyDown(event, i)}
                    className={`group/slot relative grid size-full place-items-center overflow-hidden text-sm font-medium ring-inset transition-[box-shadow,opacity] ${
                      isLocked ? 'cursor-default' : url ? 'cursor-grab touch-none select-none active:cursor-grabbing' : 'cursor-pointer'
                    } ${
                      target ? 'ring-[3px] ring-primary ring-dashed' : selected ? 'ring-[3px] ring-primary' : 'ring-0 hover:ring-2 hover:ring-primary/40'
                    } ${lifted ? 'opacity-35' : ''}`}
                    style={{ background: placeholderBackground(frame), color: frame.ink }}
                  >
                    {url ? (
                      playing && session.clips[i] ? (
                        <video
                          key={session.clips[i]}
                          src={session.clips[i] ?? undefined}
                          autoPlay
                          loop
                          muted
                          playsInline
                          aria-hidden="true"
                          draggable={false}
                          onError={onPlaybackFailure}
                          onStalled={(event) => pauseOnSustainedStall(event, onPlaybackFailure)}
                          onTimeUpdate={(event) => pauseOnDroppedFrames(event, onPlaybackFailure)}
                          className={`pointer-events-none size-full object-cover ${session.cameras[i] === 'user' ? '-scale-x-100' : ''}`}
                        />
                      ) : <img src={url} alt="" draggable={false} className="pointer-events-none size-full object-cover" />
                    ) : <span>{isLocked ? '♥' : i + 1}</span>}
                    {url && !drag && !isLocked && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-foreground/70 text-background opacity-90 backdrop-blur-sm transition-opacity sm:opacity-0 sm:group-hover/slot:opacity-90"
                      >
                        <LuGripVertical className="size-3.5" />
                      </span>
                    )}
                  </button>
                  {url && !drag && !isLocked && (
                    <button
                      type="button"
                      onClick={() => session.remove(i)}
                      aria-label={`Remove photo ${i + 1}`}
                      className="absolute right-1.5 top-1.5 grid size-7 cursor-pointer place-items-center rounded-full bg-foreground/80 text-background shadow-sm backdrop-blur-sm transition-colors hover:bg-foreground"
                    >
                      <LuX aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          <div style={{ height: `${layout.captionHeight}cqw` }} />
        </div>
      </div>
      {session.mineFilled > 1 && (
        <p className="m-0 text-center text-xs text-muted-foreground" aria-hidden={drag ? 'true' : undefined}>
          Drag a photo onto another to swap them
        </p>
      )}
      {drag && draggedUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 z-50 overflow-hidden rounded-sm shadow-lift ring-2 ring-primary"
          style={{
            width: drag.width,
            height: drag.height,
            transform: `translate(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px) scale(1.05) rotate(-2deg)`,
          }}
        >
          <img src={draggedUrl} alt="" className="size-full object-cover" />
        </div>
      )}
    </>
  )
}

