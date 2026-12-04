import { useState } from 'react'
import { LuCamera, LuChevronLeft, LuChevronRight, LuPause, LuPlay, LuRotateCcw, LuTimer, LuUpload } from 'react-icons/lu'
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
import { ConfirmDialog } from '../../features/gallery/Dialogs'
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
  const [confirmingRetake, setConfirmingRetake] = useState(false)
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

      {session.carryNotice && (
        <div role="status" className="mx-auto mt-5 flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 sm:px-6">
          <p className="min-w-0 flex-1 rounded-xl border border-primary/25 bg-blush/60 px-4 py-2.5 text-sm text-foreground">{session.carryNotice}</p>
          <Button variant="ghost" size="sm" onClick={session.dismissCarryNotice}>Dismiss</Button>
        </div>
      )}

      <div className="mx-auto mt-6 grid w-full max-w-6xl flex-1 gap-5 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="journey-card min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs label="Photo source" idPrefix="source" panelId="source-panel" value={source} onChange={setSource} tabs={sources} size="sm" />
            {/* The countdown only applies to camera photos, so it is hidden while uploading. */}
            {source === 'camera' && (
              <fieldset className="m-0 flex items-center gap-2 border-0 p-0" aria-describedby="timer-help">
                <legend className="sr-only">A little countdown</legend>
                <span aria-hidden="true" className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <LuTimer className="size-3.5" />Timer
                </span>
                <span className="inline-flex rounded-full bg-secondary p-1">
                  {([0, 3, 5] as const).map((seconds) => (
                    <label key={seconds} className="relative">
                      <input
                        type="radio"
                        name="capture-timer"
                        value={seconds}
                        checked={session.timer === seconds}
                        onChange={() => session.setTimer(seconds)}
                        className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                      />
                      <span className="flex h-8 min-w-11 items-center justify-center rounded-full px-2.5 text-[0.8125rem] font-medium text-muted-foreground transition-colors peer-checked:bg-card peer-checked:text-foreground peer-checked:shadow-xs ring-1 ring-border/60 peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/35">
                        {seconds === 0 ? 'Off' : `${seconds} seconds`}
                      </span>
                    </label>
                  ))}
                </span>
                <span id="timer-help" className="sr-only">Changing the timer applies to the next photo you take.</span>
              </fieldset>
            )}
          </div>
          <div role="tabpanel" id="source-panel" aria-labelledby={`source-${source}`}>
            {source === 'camera' ? (
              <CameraPanel
                targetLabel={targetLabel}
                remaining={remaining}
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
          {session.filled > 0 && (
            <div role="group" aria-label="Arrange photos" className="flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={!session.slots[session.active] || session.active === 0}
                onClick={() => session.swap(session.active, session.active - 1)}
                aria-label={`Move photo ${session.active + 1} earlier`}
              >
                <LuChevronLeft aria-hidden="true" />Earlier
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!session.slots[session.active] || session.active === template.photoCount - 1}
                onClick={() => session.swap(session.active, session.active + 1)}
                aria-label={`Move photo ${session.active + 1} later`}
              >
                Later<LuChevronRight aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmingRetake(true)}>
                <LuRotateCcw aria-hidden="true" />Retake all
              </Button>
            </div>
          )}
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
        Photos stay on this device, and a copy is kept so a refresh does not lose them.
      </p>
      {confirmingRetake && (
        <ConfirmDialog
          title="Retake all photos?"
          description={`This removes ${session.filled === 1 ? 'your photo' : `all ${session.filled} photos`} (and their clips) from ${template.name} so you can take them again. This cannot be undone.`}
          confirmLabel="Remove and retake"
          danger
          onConfirm={() => { session.retakeAll(); setConfirmingRetake(false) }}
          onClose={() => setConfirmingRetake(false)}
        />
      )}
      <JourneyActionBar onBack={onBack} backLabel="Back to Choose look" note="Photos stay on this device, and a copy is kept so a refresh does not lose them.">
        <ContinueButton disabled={!session.complete} onClick={onContinue}>
          {session.complete ? 'Continue' : `Add ${remaining} more ${remaining === 1 ? 'photo' : 'photos'} to continue`}
        </ContinueButton>
      </JourneyActionBar>
    </section>
  )
}
