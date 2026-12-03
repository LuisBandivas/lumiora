import { useState } from 'react'
import { LuCamera, LuLock, LuPause, LuPlay, LuTimer, LuUpload } from 'react-icons/lu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SegmentedTabs } from '@/components/ui/segmented-tabs'
import { cn } from '@/lib/utils'
import { templateSummary, type Template } from '../../features/templates/catalog'
import { CameraPanel } from '../../features/camera/CameraPanel'
import { SlotStrip } from '../../features/camera/SlotStrip'
import { UploadPanel } from '../../features/camera/UploadPanel'
import type { PhotoSession } from '../../features/camera/usePhotoSession'
import { useMotionPlayback } from '../../features/camera/useMotionPlayback'
import { ContinueButton, JourneyActionBar, JourneyIntro } from '../layouts/JourneyLayout'

type Source = 'camera' | 'upload'

interface Props {
  template: Template
  session: PhotoSession
  onBack: () => void
  onContinue: () => void
}

const sources = [
  { id: 'camera' as const, label: 'Use camera', icon: <LuCamera aria-hidden="true" /> },
  { id: 'upload' as const, label: 'Upload photos', icon: <LuUpload aria-hidden="true" /> },
]

export function CapturePage({ template, session, onBack, onContinue }: Props) {
  const [source, setSource] = useState<Source>('camera')
  const playback = useMotionPlayback()
  const targetLabel = `photo ${session.active + 1}`
  const remaining = template.photoCount - session.filled

  return (
    <section aria-labelledby="capture-heading" className="journey-screen flex flex-1 flex-col">
      <JourneyIntro
        id="capture-heading"
        step={2}
        title="Capture or upload"
        description={<>{templateSummary(template)}. Select a slot to retake or replace it.</>}
      />

      <div className="mx-auto mt-6 grid w-full max-w-6xl flex-1 gap-5 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="journey-card min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs label="Photo source" idPrefix="source" panelId="source-panel" value={source} onChange={setSource} tabs={sources} size="sm" />
            {/* The countdown only applies to camera photos, so it is hidden while uploading. */}
            {source === 'camera' && (
              <fieldset className="m-0 flex items-center gap-2 border-0 p-0" aria-describedby="timer-help">
                <legend className="sr-only">A little countdown</legend>
                <span aria-hidden="true" className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  {session.timerLocked ? <LuLock className="size-3.5" /> : <LuTimer className="size-3.5" />}Timer
                </span>
                <span className="inline-flex rounded-full bg-secondary p-1">
                  {([0, 3, 5] as const).map((seconds) => (
                    <label key={seconds} className="relative">
                      <input
                        type="radio"
                        name="capture-timer"
                        value={seconds}
                        checked={session.timer === seconds}
                        disabled={session.timerLocked}
                        onChange={() => session.setTimer(seconds)}
                        className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                      />
                      <span className="flex h-8 min-w-11 items-center justify-center rounded-full px-2.5 text-[0.8125rem] font-medium text-muted-foreground transition-colors peer-checked:bg-card peer-checked:text-foreground peer-checked:shadow-[0_1px_2px_#3b2a1f14,0_2px_8px_-2px_#3b2a1f1a] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/35 peer-disabled:opacity-60">
                        {seconds === 0 ? 'Off' : `${seconds} seconds`}
                      </span>
                    </label>
                  ))}
                </span>
                <span id="timer-help" className="sr-only">{session.timerLocked ? 'Remove all camera photos to change the timer.' : 'One timer applies to all camera photos in this template.'}</span>
              </fieldset>
            )}
          </div>
          {source === 'camera' && session.timerLocked && (
            <p className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
              <LuLock aria-hidden="true" className="size-3.5" />Timer locked while this template has camera photos. Remove them to change it.
            </p>
          )}
          <div role="tabpanel" id="source-panel" aria-labelledby={`source-${source}`}>
            {source === 'camera' ? (
              <CameraPanel
                targetLabel={targetLabel}
                timer={session.timer}
                facing={session.cameraFacing}
                onFacingChange={session.setCameraFacing}
                onCapture={session.placeCapture}
                onUseUpload={() => setSource('upload')}
              />
            ) : (
              <UploadPanel targetLabel={targetLabel} onFiles={session.place} />
            )}
          </div>
        </div>

        <div className="journey-card journey-card-tinted flex min-w-0 flex-col items-center gap-4 lg:sticky lg:top-[calc(var(--header-h)+1rem)]">
          <div className="flex w-full items-center justify-between gap-2">
            <h2 className="font-sans text-sm font-semibold tracking-normal text-foreground">Your photos</h2>
            <Badge variant={session.complete ? 'success' : 'secondary'} className="tabular-nums" aria-live="polite">
              {session.filled} of {template.photoCount} photos
            </Badge>
          </div>
          <div aria-hidden="true" className="flex w-full gap-1">
            {Array.from({ length: template.photoCount }, (_, i) => (
              <span key={i} className={cn('h-1 flex-1 rounded-full transition-colors', session.slots[i] ? 'bg-sage' : i === session.active ? 'bg-primary/40' : 'bg-border')} />
            ))}
          </div>
          <SlotStrip template={template} session={session} playing={playback.playing} onPlaybackFailure={playback.fail} />
          {session.hasMotion && (
            <Button variant="secondary" size="sm" onClick={playback.toggle}>
              {playback.playing ? <LuPause aria-hidden="true" /> : <LuPlay aria-hidden="true" />}
              {playback.playing ? 'Pause clips' : 'Play clips'}
            </Button>
          )}
          {playback.failed && <p role="status" className="text-center text-sm text-muted-foreground">Playback paused on this device. The clips are still saved; press Play to try again.</p>}
        </div>
      </div>

      <p className="mx-auto mt-4 w-full max-w-6xl px-4 text-sm text-muted-foreground sm:px-6 md:hidden">
        Photos and clips stay in this browser tab and are lost if you refresh or close it.
      </p>
      <JourneyActionBar onBack={onBack} backLabel="Back to Choose look" note="Photos and clips stay in this browser tab and are lost if you refresh or close it.">
        <ContinueButton disabled={!session.complete} onClick={onContinue}>
          {session.complete ? 'Continue' : `Add ${remaining} more ${remaining === 1 ? 'photo' : 'photos'} to continue`}
        </ContinueButton>
      </JourneyActionBar>
    </section>
  )
}
