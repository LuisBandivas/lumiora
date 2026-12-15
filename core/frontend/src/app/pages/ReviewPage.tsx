import { LuPause, LuPencil, LuPlay } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import type { PhotoSession } from '../../features/camera/usePhotoSession'
import { templateSummary, type Template } from '../../features/templates/catalog'
import { CompositionPreview } from '../../features/editor/CompositionPreview'
import type { EditSession } from '../../features/editor/useEditSettings'
import { useMotionPlayback } from '../../features/camera/useMotionPlayback'
import { ContinueButton, JourneyActionBar, JourneyIntro } from '../layouts/JourneyLayout'

interface Props {
  template: Template
  photos: PhotoSession
  edits: EditSession
  onEdit: () => void
  onContinue: () => void
}

export function ReviewPage({ template, photos, edits, onEdit, onContinue }: Props) {
  const playback = useMotionPlayback()
  return (
    <section aria-labelledby="review-heading" className="journey-screen flex flex-1 flex-col">
      <JourneyIntro
        id="review-heading"
        step={4}
        title="Review"
        description={<>{photos.hasMotion ? 'Preview your image and motion clip.' : 'Preview your image.'} {templateSummary(template)}.</>}
        aside={
          <Button variant="secondary" onClick={onEdit}>
            <LuPencil aria-hidden="true" />
            Edit
          </Button>
        }
      />

      <div className="mx-auto mt-6 w-full max-w-6xl flex-1 px-4 sm:px-6">
        <div className="journey-stage flex flex-col items-center gap-4 rounded-2xl px-4 py-8 sm:py-12">
          <div className="flex w-full min-w-0 justify-center drop-shadow-[0_24px_40px_var(--elev-print)]">
            <CompositionPreview
              template={template}
              slots={photos.slots}
              clips={photos.clips}
              cameras={photos.cameras}
              playing={playback.playing}
              onPlaybackFailure={playback.fail}
              edits={edits.settings}
              height="clamp(18rem, 60vh, 34rem)"
            />
          </div>
          {photos.hasMotion && (
            <Button variant="secondary" size="sm" onClick={playback.toggle}>
              {playback.playing ? <LuPause aria-hidden="true" /> : <LuPlay aria-hidden="true" />}
              {playback.playing ? 'Pause clip' : 'Play clip'}
            </Button>
          )}
          {playback.failed && <p role="status" className="text-sm text-muted-foreground">Playback paused on this device. Your clip is still available; press Play to try again.</p>}
        </div>
      </div>

      <JourneyActionBar note="Happy with it? Export downloads it to this device.">
        <ContinueButton onClick={onContinue}>Continue to export</ContinueButton>
      </JourneyActionBar>
    </section>
  )
}
