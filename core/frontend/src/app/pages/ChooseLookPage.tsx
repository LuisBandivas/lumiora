import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { LuChevronLeft, LuChevronRight, LuFrame, LuHeart, LuImage, LuLayoutGrid, LuShuffle, LuSquareDashed } from 'react-icons/lu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SegmentedTabs } from '@/components/ui/segmented-tabs'
import { cn } from '@/lib/utils'
import { categories, nameShowsCount, photoCountLabel, templateSummary } from '../../features/templates/catalog'
import { TemplatePreview } from '../../features/templates/TemplatePreview'
import { useTemplateSelection } from '../../features/templates/useTemplateSelection'
import { ContinueButton, JourneyActionBar, JourneyIntro } from '../layouts/JourneyLayout'
import { ChoiceGroup } from '../../components/ui/ChoiceGroup'
import type { EditSession } from '../../features/editor/useEditSettings'
import { canRotate, orientationOf, shapeTemplate, type Orientation } from '../../features/templates/shape'
import { frameStyles } from '../../features/templates/frameStyles'

interface Props {
  selection: ReturnType<typeof useTemplateSelection>
  /** Orientation and frame style live with the edits, so every later screen and the export use them. */
  edits: EditSession
  signedIn: boolean
  onContinue: () => void
}

const categoryIcons: Record<string, ReactNode> = {
  photostrips: <LuLayoutGrid aria-hidden="true" />,
  single: <LuImage aria-hidden="true" />,
  frames: <LuFrame aria-hidden="true" />,
  duet: <LuHeart aria-hidden="true" />,
  create: <LuSquareDashed aria-hidden="true" />,
}

const orientationChoices = [
  { id: 'vertical', label: 'Vertical' },
  { id: 'horizontal', label: 'Horizontal' },
]

export function ChooseLookPage({ selection, edits, signedIn, onContinue }: Props) {
  const { category, template, notice, options, selectCategory, selectTemplate, surprise, next, previous } = selection
  const { rotated = false, frameStyleId = 'bare' } = edits.settings
  const choice = { rotated, frameStyleId }
  const orientation = orientationOf(shapeTemplate(template, choice).aspect)
  const setOrientation = (value: Orientation) => {
    if (value !== orientation) edits.update({ rotated: !rotated })
  }
  const index = options.findIndex((t) => t.id === template.id)
  const neighbours = options.length > 1

  return (
    <section aria-labelledby="choose-heading" className="journey-screen flex flex-1 flex-col">
      <JourneyIntro
        id="choose-heading"
        step={1}
        title="A moment to remember."
        description="Choose a look for your photos, then make it yours."
      />

      <div className="mx-auto mt-6 w-full max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs
            label="Template categories"
            idPrefix="category"
            panelId="template-panel"
            value={category}
            onChange={selectCategory}
            tabs={categories.map((c) => ({ id: c.id, label: c.label, icon: categoryIcons[c.id] }))}
          />
          <Button variant="secondary" size="sm" onClick={surprise} disabled={!neighbours} aria-label="Surprise me: show a random template from this category">
            <LuShuffle aria-hidden="true" />
            Surprise me
          </Button>
        </div>
        {notice && (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            {notice}
          </p>
        )}
      </div>

      <div
        role="tabpanel"
        id="template-panel"
        aria-labelledby={`category-${category}`}
        className="mx-auto mt-5 grid w-full max-w-6xl flex-1 gap-5 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start lg:gap-8"
      >
        {options.length === 0 ? (
          <p className="rounded-xl border border-dashed border-input py-16 text-center text-muted-foreground lg:col-span-2">No templates in this category yet.</p>
        ) : (
          <>
            {/* Stage: the selected template, large, with previous / next. */}
            <div className="journey-stage relative flex min-w-0 flex-col items-center rounded-2xl px-3 pt-5 pb-4 sm:px-6 sm:pt-8 sm:pb-5 lg:sticky lg:top-[calc(var(--header-h)+1rem)]">
              <div className="flex w-full items-center justify-center gap-2 sm:gap-6">
                <Button variant="secondary" size="icon" onClick={previous} disabled={!neighbours} aria-label="Previous template" className="size-11 shrink-0">
                  <LuChevronLeft className="size-5" aria-hidden="true" />
                </Button>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`${template.id}-${rotated}-${frameStyleId}`}
                    className="min-w-0 flex-1 drop-shadow-[0_18px_30px_var(--elev-print)]"
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.97 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                  >
                    <TemplatePreview template={template} choice={choice} heightRem={24} height="clamp(14rem, 38svh, 24rem)" />
                  </motion.div>
                </AnimatePresence>
                <Button variant="secondary" size="icon" onClick={next} disabled={!neighbours} aria-label="Next template" className="size-11 shrink-0">
                  <LuChevronRight className="size-5" aria-hidden="true" />
                </Button>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center" aria-live="polite">
                <p className="font-serif text-2xl font-semibold text-foreground">{template.name}</p>
                <Badge variant="secondary" className="tabular-nums">
                  {nameShowsCount(template) ? '' : `${photoCountLabel(template.photoCount)} · `}{index + 1} / {options.length}
                </Badge>
              </div>
              {canRotate(template) && (
                <ChoiceGroup legend="Orientation" name="orientation" value={orientation} choices={orientationChoices}
                  onChange={(value) => setOrientation(value as Orientation)} className="mt-4 flex flex-col items-center [&_legend]:sr-only" />
              )}
              {template.duet && (
                <p role="status" className="mt-3 max-w-sm text-center text-sm text-muted-foreground">
                  You fill one half and send a link; your special someone fills the other. {signedIn ? 'Your half is shared only with them.' : 'You both need to be signed in.'}
                </p>
              )}
            </div>

            {/* Picker: every template in the category at once, so people can compare instead of paging. */}
            <div className="min-w-0">
              <h2 className="sr-only">Templates in this category</h2>
              <ul
                aria-label="Templates in this category"
                className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-2 xl:grid-cols-3"
              >
                {options.map((t) => {
                  const selected = t.id === template.id
                  return (
                    <li key={t.id} className="w-32 shrink-0 snap-start sm:w-auto">
                      <button
                        type="button"
                        onClick={() => selectTemplate(t)}
                        aria-label={templateSummary(t)}
                        aria-current={selected}
                        className={cn(
                          'group flex w-full cursor-pointer flex-col gap-2 rounded-xl border bg-card p-2.5 text-left transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5',
                          selected ? 'border-primary shadow-[0_0_0_1px_var(--primary),0_10px_24px_-14px_color-mix(in_srgb,var(--primary)_66%,transparent)]' : 'border-border shadow-card hover:border-input',
                        )}
                      >
                        <span className={cn('grid h-28 place-items-center overflow-hidden rounded-lg transition-colors', selected ? 'bg-blush/70' : 'bg-muted group-hover:bg-secondary')}>
                          <TemplatePreview template={t} choice={choice} heightRem={5.75} />
                        </span>
                        <span className="flex min-w-0 flex-col px-0.5">
                          <span className="truncate text-sm font-medium text-foreground">{t.name}</span>
                          <span className="text-xs text-muted-foreground">{photoCountLabel(t.photoCount)}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>

              {/* Frame style: the decoration around the photos, shown on the chosen template. */}
              <h2 id="frame-style-heading" className="mt-6 mb-3 font-sans text-xs font-semibold tracking-wide text-muted-foreground uppercase">Frame style</h2>
              <ul
                aria-labelledby="frame-style-heading"
                className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-2 xl:grid-cols-3"
              >
                {frameStyles.map((style) => {
                  const selected = style.id === frameStyleId
                  return (
                    <li key={style.id} className="w-32 shrink-0 snap-start sm:w-auto">
                      <button
                        type="button"
                        onClick={() => edits.update({ frameStyleId: style.id })}
                        aria-label={`${style.label} frame style. ${style.description}`}
                        aria-pressed={selected}
                        className={cn(
                          'group flex w-full cursor-pointer flex-col gap-2 rounded-xl border bg-card p-2.5 text-left transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5',
                          selected ? 'border-primary shadow-[0_0_0_1px_var(--primary),0_10px_24px_-14px_color-mix(in_srgb,var(--primary)_66%,transparent)]' : 'border-border shadow-card hover:border-input',
                        )}
                      >
                        <span className={cn('grid h-28 place-items-center overflow-hidden rounded-lg transition-colors', selected ? 'bg-blush/70' : 'bg-muted group-hover:bg-secondary')}>
                          <TemplatePreview template={template} choice={{ rotated, frameStyleId: style.id }} heightRem={5.75} />
                        </span>
                        <span className="flex min-w-0 flex-col px-0.5">
                          <span className="truncate text-sm font-medium text-foreground">{style.label}</span>
                          <span className="line-clamp-2 text-xs text-muted-foreground">{style.description}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          </>
        )}
      </div>

      <JourneyActionBar note="Photos stay in this browser while you create.">
        <ContinueButton onClick={onContinue}>{template.duet && !signedIn ? 'Sign in to continue' : 'Continue with this'}</ContinueButton>
      </JourneyActionBar>
    </section>
  )
}
