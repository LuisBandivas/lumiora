import { useEffect, useState } from 'react'
import { LuCrop, LuPalette, LuRedo2, LuRotateCcw, LuSticker, LuType, LuUndo2 } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedTabs } from '@/components/ui/segmented-tabs'
import { ChoiceGroup } from '../../components/ui/ChoiceGroup'
import type { PhotoSession } from '../../features/camera/usePhotoSession'
import type { Template } from '../../features/templates/catalog'
import { CompositionPreview } from '../../features/editor/CompositionPreview'
import { OverlayPanel } from '../../features/editor/OverlayPanel'
import { CAPTION_MAX_LENGTH, filterPresets, framePresets } from '../../features/editor/presets'
import { resolveEdits, type EditSession } from '../../features/editor/useEditSettings'
import { fontPresets } from '../../features/editor/fonts'
import { CustomAssetsPanel } from '../../features/editor/CustomAssetsPanel'
import { PhotoAdjustPanel } from '../../features/editor/PhotoAdjustPanel'
import { ContinueButton, JourneyActionBar, JourneyIntro } from '../layouts/JourneyLayout'

interface Props {
  template: Template
  photos: PhotoSession
  edits: EditSession
  onBack: () => void
  onContinue: () => void
}

type Panel = 'look' | 'photos' | 'caption' | 'stickers'

// On a phone these are tabs so one compact group shows at a time and the preview stays in view.
// From the md breakpoint (tablets and phones held sideways) every group is visible beside the preview.
const panels = [
  { id: 'look' as const, label: 'Look', icon: <LuPalette aria-hidden="true" className="max-[440px]:hidden" /> },
  { id: 'photos' as const, label: 'Photos', icon: <LuCrop aria-hidden="true" className="max-[440px]:hidden" /> },
  { id: 'caption' as const, label: 'Caption', icon: <LuType aria-hidden="true" className="max-[440px]:hidden" /> },
  { id: 'stickers' as const, label: 'Stickers and text', icon: <LuSticker aria-hidden="true" className="max-[440px]:hidden" /> },
]

const frameChoices = framePresets.map((f) => ({
  id: f.id,
  label: f.label,
  swatch: (
    <span
      aria-hidden="true"
      className="size-4 rounded-full ring-1 ring-black/10"
      style={{ background: f.background }}
    />
  ),
}))

const filterChoices = filterPresets.map((f) => ({ id: f.id, label: f.label }))

export function CustomizePage({ template, photos, edits, onBack, onContinue }: Props) {
  const { settings, update, reset, isDefault, undo, redo, canUndo, canRedo } = edits
  // Which item is selected and which tab is open are temporary UI state, apart from the edit data.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel>('look')
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)
  const resolved = resolveEdits(settings, template)
  const selected = settings.overlays.find((o) => o.id === selectedId)

  // Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z (or Ctrl+Y) redoes, except while a text field has focus: there the
  // browser's own text undo should win, or typing a caption would be undone a letter at a time by the wrong control.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey) { event.preventDefault(); undo() }
      else if ((key === 'z' && event.shiftKey) || key === 'y') { event.preventDefault(); redo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  // Selecting an item on the preview opens its controls, even if another tab was showing.
  const selectItem = (id: string | null) => {
    setSelectedId(id)
    if (id) setPanel('stickers')
  }

  // On phones the preview is pinned, so focus scrolling must leave room for it (scroll-margin-top);
  // otherwise a focused slider can land underneath the preview.
  // Class names are written out in full so Tailwind can see them.
  const panelClass = (id: Panel) =>
    `${panel === id ? 'flex' : 'hidden'} md:flex [&_:is(input,button)]:scroll-mt-[calc(var(--preview-h)+var(--header-h)+2.5rem)] [&_:is(input,button)]:scroll-mb-32 sm:[&_:is(input,button)]:scroll-mb-4 md:[&_:is(input,button)]:scroll-mt-4`

  return (
    <section aria-labelledby="customize-heading" className="journey-screen flex flex-1 flex-col">
      <JourneyIntro
        id="customize-heading"
        step={3}
        title="Customize"
        className="pt-4"
        description={<span className="hidden sm:inline">Start from the {template.name} look, then change the frame, filter, photo framing, caption, stickers and text. Your photos are not changed.</span>}
        aside={
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" onClick={undo} disabled={!canUndo} aria-label="Undo" aria-keyshortcuts="Control+Z Meta+Z" title="Undo (Ctrl+Z)">
              <LuUndo2 aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={redo} disabled={!canRedo} aria-label="Redo" aria-keyshortcuts="Control+Shift+Z Control+Y Meta+Shift+Z" title="Redo (Ctrl+Shift+Z)">
              <LuRedo2 aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                reset()
                setSelectedId(null)
              }}
              disabled={isDefault}
              className="hidden scroll-mt-4 md:inline-flex"
            >
              <LuRotateCcw aria-hidden="true" />
              Reset edits
            </Button>
          </div>
        }
      />

      <div className="mx-auto mt-2 flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 [--preview-h:clamp(11rem,38vh,18rem)] sm:px-6 md:mt-6 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-start md:gap-6 md:[--preview-h:clamp(16rem,58vh,32rem)]">
        {/* Pinned on phones so the preview stays visible while adjusting controls below it. */}
        <div className="sticky top-[var(--header-h)] z-10 -mx-4 flex justify-center bg-background/95 px-4 py-2 backdrop-blur md:top-[calc(var(--header-h)+1rem)] md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <div className="journey-stage flex w-full justify-center rounded-2xl py-2 md:px-6 md:py-8">
            <CompositionPreview
              template={template}
              slots={photos.slots}
              edits={settings}
              height="var(--preview-h)"
              overlayControls={{
                selectedId,
                onSelect: selectItem,
                onChange: edits.updateOverlay,
                onRemove: (id) => {
                  edits.removeOverlay(id)
                  setSelectedId(null)
                },
              }}
              photoControls={{
                selectedIndex: photoIndex,
                onSelect: (index) => {
                  setPhotoIndex(index)
                  if (index !== null) setPanel('photos')
                },
                onAdjust: edits.adjustPhoto,
              }}
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <SegmentedTabs label="Editing options" idPrefix="tab" panelPrefix="panel" value={panel} onChange={setPanel} tabs={panels} size="sm" className="self-start md:hidden" />

          <Card id="panel-look" role="tabpanel" aria-labelledby="tab-look" className={panelClass('look')}>
            <CardHeader className="max-md:hidden">
              <CardTitle className="flex items-center gap-2"><LuPalette aria-hidden="true" className="size-4 text-primary" />Look</CardTitle>
            </CardHeader>
            <ChoiceGroup
              legend="Frame"
              name="frame"
              value={resolved.frame.id}
              choices={frameChoices}
              onChange={(frameId) => update({ frameId })}
            />
            <ChoiceGroup
              legend="Filter"
              name="filter"
              value={resolved.filter.id}
              choices={filterChoices}
              onChange={(filterId) => update({ filterId })}
            />
            <CustomAssetsPanel kind="background" edits={edits} />
          </Card>

          <Card id="panel-photos" role="tabpanel" aria-labelledby="tab-photos" className={panelClass('photos')}>
            <CardHeader className="max-md:hidden">
              <CardTitle className="flex items-center gap-2"><LuCrop aria-hidden="true" className="size-4 text-primary" />Photos</CardTitle>
            </CardHeader>
            <PhotoAdjustPanel slots={photos.slots} edits={edits} selectedIndex={photoIndex} onSelect={setPhotoIndex} />
          </Card>

          <Card id="panel-caption" role="tabpanel" aria-labelledby="tab-caption" className={panelClass('caption')}>
            <CardHeader className="max-md:hidden">
              <CardTitle className="flex items-center gap-2"><LuType aria-hidden="true" className="size-4 text-primary" />Caption</CardTitle>
            </CardHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="caption">
                Caption <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="caption"
                type="text"
                value={settings.caption}
                maxLength={CAPTION_MAX_LENGTH}
                onChange={(e) => update({ caption: e.target.value })}
                placeholder="Add a short caption"
              />
              <p className="text-right text-xs text-muted-foreground tabular-nums">
                {settings.caption.length} / {CAPTION_MAX_LENGTH}
              </p>
            </div>
            <ChoiceGroup legend="Caption font" name="caption-font" value={settings.captionFontId}
              choices={fontPresets.map((font) => ({ id: font.id, label: font.label }))}
              onChange={(captionFontId) => update({ captionFontId })} />
          </Card>

          <Card id="panel-stickers" role="tabpanel" aria-labelledby="tab-stickers" className={panelClass('stickers')}>
            <CardHeader className="max-md:hidden">
              <CardTitle className="flex items-center gap-2"><LuSticker aria-hidden="true" className="size-4 text-primary" />Stickers and text</CardTitle>
            </CardHeader>
            <OverlayPanel
              edits={edits}
              textColor={resolved.frame.ink}
              selected={selected}
              onSelect={selectItem}
            />
            <CustomAssetsPanel kind="sticker" edits={edits} onSelect={(id) => selectItem(id)} />
          </Card>

          <Button
            variant="secondary"
            onClick={() => {
              reset()
              setSelectedId(null)
            }}
            disabled={isDefault}
            className="scroll-mb-32 scroll-mt-[calc(var(--preview-h)+var(--header-h)+2.5rem)] self-start sm:scroll-mb-4 md:hidden"
          >
            <LuRotateCcw aria-hidden="true" />
            Reset edits
          </Button>
        </div>
      </div>

      <JourneyActionBar onBack={onBack} backLabel="Back to Capture or upload" note="Edits apply on top of your photos; the originals are never changed.">
        <ContinueButton onClick={onContinue}>Continue to review</ContinueButton>
      </JourneyActionBar>
    </section>
  )
}
