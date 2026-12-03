import { LuX } from 'react-icons/lu'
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

// Shows the template's slots, laid out like the final composition, filled with local photos.
// Selecting a slot targets it for retake or replace.
export function SlotStrip({ template, session, playing, onPlaybackFailure }: Props) {
  const { layout } = template
  const { columns, rows } = gridOf(template.columns, template.photoCount)
  const frame = framePresets.find((f) => f.id === template.defaults.frameId) ?? framePresets[0]
  return (
    <div
      role="group"
      aria-label={`${template.name} photo slots`}
      className="overflow-hidden rounded-sm shadow-lift ring-1 ring-black/5"
      style={{
        width: `min(100%, calc(clamp(14rem, 50vh, 28rem) * ${template.aspect}))`,
        aspectRatio: String(template.aspect),
        background: frame.background,
        containerType: 'inline-size',
      }}
    >
      <div
        className="flex size-full flex-col"
        style={{ padding: `${layout.padding}cqw`, gap: `${layout.gap}cqw` }}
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
            const selected = i === session.active
            return (
              <div key={i} className="relative min-h-0">
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-label={`Photo ${i + 1}, ${url ? 'filled' : 'empty'}${selected ? ', selected' : ''}`}
                  onClick={() => session.select(i)}
                  className={`grid size-full cursor-pointer place-items-center overflow-hidden text-sm font-medium ring-inset transition-shadow ${
                    selected ? 'ring-[3px] ring-primary' : 'ring-0 hover:ring-2 hover:ring-primary/40'
                  }`}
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
                        onError={onPlaybackFailure}
                        onStalled={(event) => pauseOnSustainedStall(event, onPlaybackFailure)}
                        onTimeUpdate={(event) => pauseOnDroppedFrames(event, onPlaybackFailure)}
                        className={`size-full object-cover ${session.cameras[i] === 'user' ? '-scale-x-100' : ''}`}
                      />
                    ) : <img src={url} alt="" className="size-full object-cover" />
                  ) : <span>{i + 1}</span>}
                </button>
                {url && (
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
  )
}
