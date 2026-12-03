import { LuCalendar, LuTrash2, LuType } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChoiceGroup } from '../../components/ui/ChoiceGroup'
import {
  MAX_OVERLAYS,
  overlaysRemaining,
  SIZE_RANGE,
  TEXT_MAX_LENGTH,
  createDateStamp,
  createSticker,
  createText,
  overlayColors,
  overlayLabel,
  stickerPresets,
  type OverlayItem,
} from './overlays'
import type { EditSession } from './useEditSettings'
import { fontPresets } from './fonts'

interface Props {
  edits: EditSession
  /** Default text color, chosen to stay readable on the current frame. */
  textColor: string
  selected: OverlayItem | undefined
  onSelect: (id: string | null) => void
}

const colorChoices = overlayColors.map((c) => ({
  id: c.value,
  label: c.label,
  swatch: (
    <span aria-hidden="true" className="size-4 rounded-full ring-1 ring-line" style={{ background: c.value }} />
  ),
}))

export function OverlayPanel({ edits, textColor, selected, onSelect }: Props) {
  const { settings, addOverlay, updateOverlay, removeOverlay } = edits
  const count = settings.overlays.length
  const full = count >= MAX_OVERLAYS

  const add = (item: OverlayItem) => {
    addOverlay(item)
    onSelect(item.id)
  }

  const range = selected ? SIZE_RANGE[selected.kind] : SIZE_RANGE.sticker

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-2.5 p-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Add a sticker or text</legend>
        <div className="flex flex-wrap gap-2">
          {stickerPresets.map((sticker) => (
            <button
              key={sticker.id}
              type="button"
              disabled={full}
              onClick={() => add(createSticker(sticker.id, count))}
              aria-label={`Add ${sticker.label} sticker`}
              className="grid size-11 cursor-pointer place-items-center rounded-xl border border-border bg-card text-foreground shadow-xs transition-[border-color,color,transform] hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
                <path d={sticker.path} fill="currentColor" fillRule={sticker.evenodd ? 'evenodd' : 'nonzero'} />
              </svg>
            </button>
          ))}
          <Button variant="secondary" disabled={full} onClick={() => add(createText(textColor, count))} className="h-11 rounded-xl">
            <LuType aria-hidden="true" />
            Add text
          </Button>
          <Button variant="secondary" disabled={full} onClick={() => add(createDateStamp())} className="h-11 rounded-xl">
            <LuCalendar aria-hidden="true" />
            Add date
          </Button>
        </div>
        <p role="status" className={`mt-2 text-xs font-medium ${full ? 'text-destructive' : 'text-muted-foreground'}`}>
          {full ? `Limit of ${MAX_OVERLAYS} items reached. Remove one to add another.` : `${overlaysRemaining(count)} of ${MAX_OVERLAYS} left`}
        </p>
        {!full && <p className="mt-1 text-xs text-muted-foreground">Drag items on the preview, or select one and use the arrow keys.</p>}
      </fieldset>

      {selected && (
        <div className="flex flex-col gap-4 rounded-xl border border-primary/25 bg-blush/35 p-4" role="group" aria-label={`Edit ${overlayLabel(selected)}`}>
          <p className="text-sm font-semibold">{overlayLabel(selected)}</p>

          {selected.kind === 'text' && (
            <div>
              <label htmlFor="overlay-text" className="mb-1 block text-sm font-medium">
                Text
              </label>
              <Input
                id="overlay-text"
                type="text"
                value={selected.text}
                maxLength={TEXT_MAX_LENGTH}
                onChange={(e) => updateOverlay(selected.id, { text: e.target.value })}
                className="mb-4"
              />
              <ChoiceGroup legend="Text font" name="overlay-font" value={selected.fontId ?? 'default'}
                choices={fontPresets.map((font) => ({ id: font.id, label: font.label }))}
                onChange={(fontId) => updateOverlay(selected.id, { fontId })} />
            </div>
          )}

          <div>
            <label htmlFor="overlay-size" className="mb-1 block text-sm font-medium">
              Size
            </label>
            <input
              id="overlay-size"
              type="range"
              min={range.min}
              max={range.max}
              value={selected.size}
              onChange={(e) => updateOverlay(selected.id, { size: Number(e.target.value) })}
              className="w-full cursor-pointer accent-primary"
            />
          </div>

          <div>
            <label htmlFor="overlay-rotation" className="mb-1 block text-sm font-medium">
              Rotation <span className="font-normal text-muted-foreground">{selected.rotation}°</span>
            </label>
            <input
              id="overlay-rotation"
              type="range"
              min={-180}
              max={180}
              step={5}
              value={selected.rotation}
              onChange={(e) => updateOverlay(selected.id, { rotation: Number(e.target.value) })}
              className="w-full cursor-pointer accent-primary"
            />
          </div>

          {selected.kind !== 'image' && <ChoiceGroup
            legend="Color"
            name="overlay-color"
            value={selected.color}
            choices={colorChoices}
            onChange={(color) => updateOverlay(selected.id, { color })}
          />}

          <div>
            <Button
              variant="destructive-outline"
              size="sm"
              onClick={() => {
                removeOverlay(selected.id)
                onSelect(null)
              }}
            >
              <LuTrash2 aria-hidden="true" />
              Remove
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
