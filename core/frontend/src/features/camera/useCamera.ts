import { useCallback, useEffect, useRef, useState } from 'react'
import { cameraChoices, type CameraChoice } from './cameraDevices'
import type { CameraFacing } from './usePhotoSession'

export type CameraState = 'idle' | 'requesting' | 'ready' | 'denied' | 'unavailable' | 'back-unavailable' | 'error'

function classify(error: unknown): CameraState {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'unavailable'
  }
  return 'error'
}

// Camera access starts only when start() is called, so the permission prompt follows a user choice.
export function useCamera(initialFacing: CameraFacing, onFacingChange: (facing: CameraFacing) => void) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const requestRef = useRef(0)
  const [state, setState] = useState<CameraState>('idle')
  const [choices, setChoices] = useState<CameraChoice[]>([])
  const [deviceId, setDeviceId] = useState<string | null>(null)

  const release = useCallback(() => {
    requestRef.current++
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const stop = useCallback(() => {
    release()
    setState('idle')
  }, [release])

  /** Names are only available once permission is granted, so this runs after a stream starts and when cameras change. */
  const refreshChoices = useCallback(async () => {
    try {
      setChoices(cameraChoices(await navigator.mediaDevices.enumerateDevices()))
    } catch {
      setChoices([])
    }
  }, [])

  const [facing, setFacing] = useState<CameraFacing>(initialFacing)
  /** Starts the camera by direction, or a specific camera when `chosenDeviceId` is given. */
  const start = useCallback(async (requestedFacing: CameraFacing = facing, chosenDeviceId?: string) => {
    release()
    if (!navigator.mediaDevices?.getUserMedia) {
      setState('unavailable')
      return
    }
    const request = requestRef.current
    setState('requesting')
    try {
      const size = { width: { ideal: 1280 }, height: { ideal: 960 } }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: chosenDeviceId ? { deviceId: { exact: chosenDeviceId }, ...size } : { facingMode: { exact: requestedFacing }, ...size },
        audio: false,
      })
      // The person left or restarted while the permission prompt was open.
      if (request !== requestRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      const settings = stream.getVideoTracks()[0]?.getSettings()
      // A specific camera reports its own direction; webcams report none and are treated as facing the person.
      const actualFacing: CameraFacing = chosenDeviceId ? (settings?.facingMode === 'environment' ? 'environment' : 'user') : requestedFacing
      setFacing(actualFacing)
      setDeviceId(settings?.deviceId ?? chosenDeviceId ?? null)
      onFacingChange(actualFacing)
      const video = videoRef.current
      if (video) {
        video.srcObject = stream
        await video.play().catch(() => undefined)
      }
      setState('ready')
      void refreshChoices()
    } catch (error) {
      if (request === requestRef.current) {
        const classified = classify(error)
        setState(requestedFacing === 'environment' && !chosenDeviceId && classified === 'unavailable' ? 'back-unavailable' : classified)
      }
    }
  }, [release, facing, onFacingChange, refreshChoices])

  // Cameras can be plugged in or removed while the page is open.
  useEffect(() => {
    if (state !== 'ready' || !navigator.mediaDevices?.addEventListener) return
    const devices = navigator.mediaDevices
    const onChange = () => void refreshChoices()
    devices.addEventListener('devicechange', onChange)
    return () => devices.removeEventListener('devicechange', onChange)
  }, [state, refreshChoices])

  // Stop old tracks when leaving the screen.
  useEffect(() => release, [release])

  return { videoRef, state, facing, choices, deviceId, start, stop }
}
