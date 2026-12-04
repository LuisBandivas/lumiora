import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { captureFrame } from './captureFrame'
import { useCamera } from './useCamera'
import { playableClipUrl, startClip } from './recordClip'
import type { CameraFacing, TimerSeconds } from './usePhotoSession'
import { LuAperture, LuCamera, LuCameraOff, LuRepeat, LuSquare } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/input'
import { useBurst } from './useBurst'

// A capture clip lasts as long as the countdown it was recorded during.

interface Props {
  /** Which slot the next photo goes to, e.g. "photo 2". */
  targetLabel: string
  /** How many photo slots are still empty; "Take all" is offered when there are at least two. */
  remaining: number
  timer: TimerSeconds
  facing: CameraFacing
  onFacingChange: (facing: CameraFacing) => void
  /** `seconds` is the timer this shot was started with, so changing the timer mid-countdown cannot mislabel its clip. */
  onCapture: (url: string, clipUrl: string | null, facing: CameraFacing, seconds: TimerSeconds) => void
  onUseUpload: () => void
}

export function CameraPanel({ targetLabel, remaining, timer, facing: initialFacing, onFacingChange, onCapture, onUseUpload }: Props) {
  const { videoRef, state, facing, choices, deviceId, start, stop } = useCamera(initialFacing, onFacingChange)
  const remainingRef = useRef(remaining)
  useEffect(() => { remainingRef.current = remaining })
  // "Take all" repeats the ordinary shot for every empty slot, with a short pause between shots.
  const beginShotRef = useRef<() => void>(() => undefined)
  const burst = useBurst({ remaining, onNext: () => beginShotRef.current() })
  const { shotDone } = burst
  const [count, setCount] = useState<number | null>(null)
  const [capturing, setCapturing] = useState(false)
  const [captureError, setCaptureError] = useState(false)
  const [clipError, setClipError] = useState(false)
  const recordingRef = useRef<ReturnType<typeof startClip> | null>(null)
  const shotSecondsRef = useRef<TimerSeconds>(timer)

  useEffect(() => () => {
    recordingRef.current?.cancel()
    recordingRef.current = null
  }, [])

  // Keep the latest callback without restarting the countdown timer when the parent re-renders.
  const onCaptureRef = useRef(onCapture)
  useEffect(() => {
    onCaptureRef.current = onCapture
  })

  const shoot = useCallback(async () => {
    const video = videoRef.current
    if (!video) return
    setCapturing(true)
    const recording = recordingRef.current
    recordingRef.current = null
    const clipResult = recording?.stop().catch(() => null)
    try {
      const photoUrl = await captureFrame(video, facing === 'user')
      const clipBlob = await clipResult
      const clipUrl = clipBlob ? await playableClipUrl(clipBlob) : null
      onCaptureRef.current(photoUrl, clipUrl, facing, shotSecondsRef.current)
      setClipError(!clipUrl)
      setCaptureError(false)
      // A photo without a clip is still a good photo, so the burst carries on.
      shotDone(true, remainingRef.current > 1)
    } catch {
      setCaptureError(true)
      shotDone(false, false)
    } finally {
      setCapturing(false)
    }
  }, [videoRef, facing, shotDone])

  useEffect(() => {
    if (count === null) return
    const id = setTimeout(() => {
      if (count > 1) {
        setCount(count - 1)
      } else {
        setCount(null)
        void shoot()
      }
    }, 1000)
    return () => clearTimeout(id)
  }, [count, shoot])

  /** One ordinary shot: start recording the clip, then count down (or shoot at once with the timer off). */
  const beginShot = useCallback(() => {
    const stream = videoRef.current?.srcObject
    shotSecondsRef.current = timer
    try {
      recordingRef.current = timer > 0 && stream instanceof MediaStream ? startClip(stream) : null
      setClipError(timer > 0 && !recordingRef.current)
    } catch {
      recordingRef.current = null
      setClipError(timer > 0)
    }
    if (timer === 0) void shoot()
    else setCount(timer)
  }, [videoRef, timer, shoot])
  useEffect(() => { beginShotRef.current = beginShot })

  /** Stops a burst, including a countdown already running. A shot already being captured still finishes. */
  const stopBurst = () => {
    burst.stop()
    setCount(null)
    recordingRef.current?.cancel()
    recordingRef.current = null
  }

  const ready = state === 'ready'
  const busy = count !== null || capturing
  const locked = busy || burst.active

  const status = capturing
    ? 'Capturing photo…'
    : count !== null
      ? `Taking ${targetLabel} in ${timer} seconds. Get ready.`
      : burst.active
        ? 'Next photo in a moment. Press Stop to finish early.'
        : captureError
          ? 'That photo could not be captured. Try again.'
          : clipError
            ? 'Photo saved without a clip. Select that photo slot to retake it.'
            : ready
              ? `Camera ready. Next: ${targetLabel}.`
              : ''

  return (
    <div>
      <div className="camera-preview-shell relative mx-auto aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#1d1916]">
        <video
          ref={videoRef}
          playsInline
          muted
          aria-label="Live camera preview"
          className={`size-full object-cover ${facing === 'user' ? '-scale-x-100' : ''} ${ready ? '' : 'hidden'}`}
        />

        {!ready && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-surface">
            <CameraMessage state={state} onStart={start} onUseUpload={onUseUpload} />
          </div>
        )}

        <AnimatePresence>
          {count !== null && (
            <motion.div
              key={count}
              aria-hidden="true"
              initial={{ opacity: 0, scale: 1.4 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 grid place-items-center text-8xl font-semibold text-surface drop-shadow-lg"
            >
              {count}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p role="status" className="mt-3 min-h-6 text-center text-sm text-muted-foreground">
        {status}
      </p>
      {/* The big on-screen number is hidden from assistive technology; this says each second out loud, once. */}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-testid="countdown-announcer">
        {count !== null ? String(count) : ''}
      </p>

      {ready && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          {choices.length > 1 && (
            <label className="flex min-w-0 items-center gap-2 text-sm font-medium">Camera
              <NativeSelect aria-label="Choose camera" value={deviceId ?? ''} disabled={locked}
                onChange={(event) => void start(facing, event.target.value)}
                className="w-auto max-w-56 rounded-full">
                {deviceId === null && <option value="" disabled>Choose a camera</option>}
                {choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
              </NativeSelect>
            </label>
          )}
          <label className="flex items-center gap-2 text-sm font-medium">Facing
            <NativeSelect aria-label="Camera direction" value={facing} disabled={locked}
              onChange={(event) => void start(event.target.value as CameraFacing)}
              className="w-auto rounded-full">
              <option value="user">Front</option><option value="environment">Back</option>
            </NativeSelect>
          </label>
          {burst.active ? (
            <Button size="lg" variant="destructive-outline" onClick={stopBurst} className="px-7">
              <LuSquare aria-hidden="true" className="size-4" />
              Stop
            </Button>
          ) : (
            <>
              <Button size="lg" disabled={busy} onClick={beginShot} className="px-7">
                <LuAperture aria-hidden="true" className="size-5" />
                Take {targetLabel}
              </Button>
              {remaining >= 2 && (
                <Button size="lg" variant="secondary" disabled={busy} onClick={burst.start}>
                  <LuRepeat aria-hidden="true" className="size-4" />
                  Take all {remaining}
                </Button>
              )}
            </>
          )}
          <Button variant="ghost" disabled={locked} onClick={stop}>
            <LuCameraOff aria-hidden="true" />
            Turn off camera
          </Button>
        </div>
      )}
    </div>
  )
}

interface MessageProps {
  state: ReturnType<typeof useCamera>['state']
  onStart: (facing?: CameraFacing) => void
  onUseUpload: () => void
}

function CameraMessage({ state, onStart, onUseUpload }: MessageProps) {
  const button = 'mt-4 inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-card px-5 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-white/50 focus-visible:outline-none'
  switch (state) {
    case 'requesting':
      return (
        <div>
          <p className="font-medium">Waiting for camera permission…</p>
          <p className="mt-1 text-sm opacity-80">Choose Allow in your browser's prompt to start.</p>
        </div>
      )
    case 'denied':
      return (
        <div>
          <p className="font-medium">Camera access is blocked.</p>
          <p className="mt-1 text-sm opacity-80">
            Your browser was told not to let Ephemora use the camera. To change that, click the camera or lock icon
            next to the address, set Camera to Allow, then try again. You can also upload photos instead.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => onStart()} className={button}>
              Try again
            </button>
            <button type="button" onClick={onUseUpload} className={button}>
              Upload instead
            </button>
          </div>
        </div>
      )
    case 'back-unavailable':
      return <div><p className="font-medium">Back camera unavailable.</p><p className="mt-1 text-sm opacity-80">Choose the front camera or upload photos.</p><div className="flex justify-center gap-2"><button type="button" onClick={() => onStart('user')} className={button}>Use front camera</button><button type="button" onClick={onUseUpload} className={button}>Upload instead</button></div></div>
    case 'unavailable':
      return (
        <div>
          <p className="font-medium">No camera available.</p>
          <p className="mt-1 text-sm opacity-80">
            This device has no usable camera or the browser does not support it. Upload photos instead.
          </p>
          <button type="button" onClick={onUseUpload} className={button}>
            Upload instead
          </button>
        </div>
      )
    case 'error':
      return (
        <div>
          <p className="font-medium">The camera could not start.</p>
          <p className="mt-1 text-sm opacity-80">Another app may be using it. Close it and try again.</p>
            <button type="button" onClick={() => onStart()} className={button}>
            Try again
          </button>
        </div>
      )
    default:
      return (
        <div className="flex flex-col items-center">
          <span aria-hidden="true" className="mb-3 grid size-14 place-items-center rounded-full bg-white/10 ring-1 ring-white/15"><LuCamera className="size-6" /></span>
          <p className="font-serif text-2xl font-medium">Use your camera</p>
          <p className="mt-1 max-w-sm text-sm opacity-75">
            Your browser will ask to use the camera. Choose Allow. The picture stays on this device and is not uploaded,
            and you can turn the camera off any time.
          </p>
          <button type="button" onClick={() => onStart()} className={button}>
            Turn on camera
          </button>
        </div>
      )
  }
}
