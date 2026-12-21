import type { ReactNode } from 'react'
import { LuArrowDownToLine, LuArrowLeftToLine, LuArrowRightToLine, LuArrowUpToLine, LuCrosshair, LuRotateCcw } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { align, isNeutral, MAX_ZOOM, MIN_ZOOM, normalizeAdjust, type Alignment } from './photoAdjust'
import { photoAdjustAt, type EditSession } from './useEditSettings'

interface Props {
  slots: (string | null)[]
  edits: EditSession
  selectedIndex: number | null
  onSelect: (index: number | null) => void
}

const alignments: { id: Alignment; label: string; icon: ReactNode }[] = [
  { id: 'left', label: 'Align left', icon: <LuArrowLeftToLine aria-hidden="true" /> },
  { id: 'center', label: 'Center horizontally', icon: <LuCrosshair aria-hidden="true" /> },
  { id: 'right', label: 'Align right', icon: <LuArrowRightToLine aria-hidden="true" /> },
  { id: 'top', label: 'Align top', icon: <LuArrowUpToLine aria-hidden="true" /> },
  { id: 'middle', label: 'Center vertically', icon: <LuCrosshair aria-hidden="true" className="rotate-90" /> },
  { id: 'bottom', label: 'Align bottom', icon: <LuArrowDownToLine aria-hidden="true" /> },
]

/** Crop, zoom and align each photo inside its cell. The photo itself is never changed; only how it is framed. */
export function PhotoAdjustPanel({ slots, edits, selectedIndex, onSelect }: Props) {
  const filled = slots.map((url, index) => ({ url, index })).filter((slot): slot is { url: string; index: number } => Boolean(slot.url))
  const index = selectedIndex !== null && slots[selectedIndex] ? selectedIndex : filled[0]?.index ?? null
  if (index === null) return <p className="text-sm text-muted-foreground">Add photos first, then frame each one here.</p>
  const adjust = normalizeAdjust(photoAdjustAt(edits.settings, index))
  const set = (next: typeof adjust | null) => edits.adjustPhoto(index, next)

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-2.5 p-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Photo</legend>
        <div className="flex flex-wrap gap-2">
          {filled.map((slot) => (
            <button
              key={slot.index}
              type="button"
              onClick={() => onSelect(slot.index)}
              aria-pressed={slot.index === index}
              aria-label={`Photo ${slot.index + 1}`}
              className={cn(
                'size-12 cursor-pointer overflow-hidden rounded-lg border bg-muted transition-[border-color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/35 focus-visible:outline-none',
                slot.index === index ? 'border-foreground shadow-[0_0_0_1px_var(--foreground)]' : 'border-border hover:border-input',
              )}
            >
              <img src={slot.url} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Drag a photo on the preview to reposition it; pinch or Ctrl + scroll to zoom.</p>
      </fieldset>

      <div>
        <label htmlFor="photo-zoom" className="mb-1 block text-sm font-medium">
          Zoom <span className="font-normal text-muted-foreground tabular-nums">{Math.round(adjust.zoom * 100)}%</span>
        </label>
        <input
          id="photo-zoom"
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={adjust.zoom}
          onChange={(e) => set({ ...adjust, zoom: Number(e.target.value) })}
          className="w-full cursor-pointer accent-primary"
        />
      </div>

      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-2.5 p-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Align</legend>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
          {alignments.map((option) => (
            <Button key={option.id} variant="secondary" size="icon" aria-label={option.label} title={option.label} onClick={() => set(align(adjust, option.id))}>
              {option.icon}
            </Button>
          ))}
        </div>
      </fieldset>

      <div>
        <Button variant="ghost" size="sm" disabled={isNeutral(adjust)} onClick={() => set(null)}>
          <LuRotateCcw aria-hidden="true" />
          Reset this photo
        </Button>
      </div>
    </div>
  )
}
