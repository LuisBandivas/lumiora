import { useState } from 'react'
import { gridOf } from '../templates/layout'
import type { Template } from '../templates/catalog'
import { describeComposition } from './describeComposition'
import { OverlayLayer, type OverlayControls } from './OverlayLayer'
import { placeholderBackground } from './presets'
import { photoAdjustAt, resolveEdits, type EditSettings } from './useEditSettings'
import { AdjustablePhoto, type PhotoControls } from './AdjustablePhoto'
import { adjustStyle } from './photoAdjust'
import { FrameDecorLayer } from './FrameDecorLayer'
import { findFrameStyle } from '../templates/frameStyles'
import { pauseOnDroppedFrames, pauseOnSustainedStall } from '../camera/useMotionPlayback'
import { fontFamilyFor, useEditFonts } from './fonts'
import type { CameraFacing } from '../camera/usePhotoSession'

interface Props {
  template: Template
  slots: (string | null)[]
  clips?: (string | null)[]
  cameras?: (CameraFacing | null)[]
  playing?: boolean
  onPlaybackFailure?: () => void
  edits: EditSettings
  /** CSS height of the preview; width follows the export aspect ratio. */
  height?: string
  /** Makes stickers and text selectable and movable. Review and Export leave this out. */
  overlayControls?: OverlayControls
  /** Makes photos draggable and zoomable inside their cells. Only Customize passes this. */
  photoControls?: PhotoControls
}

// Renders the composition from the original photos plus edit choices. Reused by every screen.
export function CompositionPreview({
  template,
  slots,
  clips,
  cameras,
  playing = false,
  onPlaybackFailure,
  edits,
  height = 'clamp(16rem, 55vh, 30rem)',
  overlayControls,
  photoControls,
}: Props) {
  const { frame, filter, caption, overlays } = resolveEdits(edits, template)
  const { layout } = template
  const { columns, rows } = gridOf(template.columns, template.photoCount)
  const [failed, setFailed] = useState(false)
  useEditFonts(edits)
  // A frame style may round the photos: its share of the photo's short side, in the preview's own width units.
  const cellWidth = (100 - 2 * layout.padding - (columns - 1) * layout.gap) / columns
  const radius = (findFrameStyle(edits.frameStyleId).photoRadius ?? 0) * Math.min(cellWidth, cellWidth / template.cellRatio)

  const description = describeComposition({
    templateName: template.name,
    photoCount: slots.filter(Boolean).length,
    filterLabel: filter.label,
    frameLabel: frame.label,
    caption,
    overlays,
  })

  return (
    <figure className="m-0 flex min-w-0 max-w-full flex-col items-center gap-2" style={{ width: `calc(${height} * ${template.aspect})` }}>
      <div
        // Interactive items must stay reachable, so only the read-only preview is an image.
        role={overlayControls || photoControls ? 'group' : 'img'}
        // A press anywhere that is not a sticker or text item (those stop the event) lets go of the selected item.
        onPointerDown={() => overlayControls?.onSelect(null)}
        aria-label={description}
        className="relative overflow-hidden shadow-md ring-1 ring-line transition-colors duration-200"
        style={{
          width: '100%',
          aspectRatio: String(template.aspect),
          background: frame.background,
          backgroundImage: edits.backgroundUrl ? `url(${JSON.stringify(edits.backgroundUrl)})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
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
            {slots.map((url, i) => (
              <AdjustablePhoto key={i} index={i} adjust={photoAdjustAt(edits, i)} controls={photoControls} filled={Boolean(url)} background={placeholderBackground(frame)} radius={radius ? `${radius}cqw` : undefined}>
                {url && playing && clips?.[i] ? (
                  // The mirror sits on a wrapper so it flips the already-cropped picture, as the export does.
                  <div className={`size-full overflow-hidden ${cameras?.[i] === 'user' ? '-scale-x-100' : ''}`}>
                    <video
                      key={clips[i]}
                      src={clips[i] ?? undefined}
                      autoPlay
                      loop
                      muted
                      playsInline
                      aria-hidden="true"
                      onError={onPlaybackFailure}
                      onStalled={(event) => onPlaybackFailure && pauseOnSustainedStall(event, onPlaybackFailure)}
                      onTimeUpdate={(event) => onPlaybackFailure && pauseOnDroppedFrames(event, onPlaybackFailure)}
                      className="size-full object-cover"
                      style={{ filter: filter.css, ...adjustStyle(photoAdjustAt(edits, i)) }}
                    />
                  </div>
                ) : url && (
                  <img
                    src={url}
                    alt=""
                    draggable={false}
                    onError={() => setFailed(true)}
                    className="size-full object-cover select-none"
                    style={{ filter: filter.css, ...adjustStyle(photoAdjustAt(edits, i)) }}
                  />
                )}
              </AdjustablePhoto>
            ))}
          </div>
          {/* The caption band is always reserved so typing never resizes the photos. */}
          <p
            className="m-0 flex items-center justify-center truncate text-center font-medium"
            style={{
              height: `${layout.captionHeight}cqw`,
              fontSize: `${layout.captionFont}cqw`,
              color: frame.ink,
              fontFamily: fontFamilyFor(edits.captionFontId),
            }}
          >
            {caption}
          </p>
        </div>
        <FrameDecorLayer template={template} frameStyleId={edits.frameStyleId} frame={frame} />
        <OverlayLayer items={overlays} controls={overlayControls} />
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          A photo could not be displayed. Go back to Capture or upload and replace it.
        </p>
      )}
    </figure>
  )
}
