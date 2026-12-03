import { useCallback, useMemo, useState } from 'react'
import type { Template } from '../templates/catalog'
import { compositionSeconds } from './clipDuration'

/** A filled slot holds an object URL for a photo that exists only in this browser. */
export type Slots = (string | null)[]
export type TimerSeconds = 0 | 3 | 5
export type CameraFacing = 'user' | 'environment'

/**
 * Fills the active slot first, then the remaining empty slots in order.
 * `discarded` lists URLs that found no slot; `replaced` lists URLs that were overwritten.
 */
export function placePhotos(slots: Slots, active: number, urls: string[]) {
  const order = [active, ...slots.map((_, i) => i).filter((i) => i !== active && slots[i] === null)]
  const next = [...slots]
  const discarded: string[] = []
  const replaced: string[] = []
  urls.forEach((url, k) => {
    const i = order[k]
    if (i === undefined) {
      discarded.push(url)
      return
    }
    const old = next[i]
    if (old) replaced.push(old)
    next[i] = url
  })
  const nextEmpty = next.findIndex((u) => u === null)
  return {
    next,
    nextActive: nextEmpty === -1 ? active : nextEmpty,
    placed: urls.length - discarded.length,
    discarded,
    replaced,
  }
}

// Photos are stored per template ID, so switching template neither loses photos nor mismatches
// slot counts. How to migrate photos between templates remains an open decision (docs/FEATURES.md).
export function usePhotoSession(template: Template) {
  const [store, setStore] = useState<Record<string, Slots>>({})
  const [clipStore, setClipStore] = useState<Record<string, Slots>>({})
  const [cameraStore, setCameraStore] = useState<Record<string, (CameraFacing | null)[]>>({})
  const [timerStore, setTimerStore] = useState<Record<string, TimerSeconds>>({})
  // The timer each clip was recorded with, per slot. The timer can change between photos.
  const [clipSecondsStore, setClipSecondsStore] = useState<Record<string, (TimerSeconds | null)[]>>({})
  const [lastTimer, setLastTimer] = useState<TimerSeconds>(3)
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>('user')
  const rememberCameraFacing = useCallback((value: CameraFacing) => setCameraFacing(value), [])
  const [activeRaw, setActive] = useState(0)

  const slots = useMemo<Slots>(
    () => store[template.id] ?? Array.from({ length: template.photoCount }, () => null),
    [store, template],
  )
  const clips = useMemo<Slots>(
    () => clipStore[template.id] ?? Array.from({ length: template.photoCount }, () => null),
    [clipStore, template],
  )
  const cameras = cameraStore[template.id] ?? Array.from({ length: template.photoCount }, () => null)
  const timer = timerStore[template.id] ?? lastTimer
  const clipSeconds = clipSecondsStore[template.id] ?? Array.from({ length: template.photoCount }, () => null)
  const active = Math.min(activeRaw, template.photoCount - 1)
  const filled = slots.filter(Boolean).length

  const commit = (next: Slots, nextActive: number) => {
    setStore((s) => ({ ...s, [template.id]: next }))
    setActive(nextActive)
  }

  /** Fills the active slot first, then the remaining empty slots. Returns how many were placed. */
  const place = (urls: string[]) => {
    const result = placePhotos(slots, active, urls)
    ;[...result.discarded, ...result.replaced].forEach((url) => URL.revokeObjectURL(url))
    const nextClips = [...clips]
    result.next.forEach((url, index) => {
      if (url !== slots[index] && nextClips[index]) {
        URL.revokeObjectURL(nextClips[index])
        nextClips[index] = null
      }
    })
    const nextCameras = [...cameras]
    result.next.forEach((url, index) => {
      if (url !== slots[index]) nextCameras[index] = null
    })
    const nextSeconds = [...clipSeconds]
    result.next.forEach((url, index) => {
      if (url !== slots[index]) nextSeconds[index] = null
    })
    setClipSecondsStore((s) => ({ ...s, [template.id]: nextSeconds }))
    setCameraStore((s) => ({ ...s, [template.id]: nextCameras }))
    setClipStore((s) => ({ ...s, [template.id]: nextClips }))
    commit(result.next, result.nextActive)
    return result.placed
  }

  const placeCapture = (photoUrl: string, clipUrl: string | null, facing: CameraFacing, seconds: TimerSeconds) => {
    const result = placePhotos(slots, active, [photoUrl])
    ;[...result.discarded, ...result.replaced].forEach((url) => URL.revokeObjectURL(url))
    if (!result.placed) {
      if (clipUrl) URL.revokeObjectURL(clipUrl)
      return
    }
    const nextClips = [...clips]
    if (nextClips[active]) URL.revokeObjectURL(nextClips[active])
    nextClips[active] = clipUrl
    const nextCameras = [...cameras]
    nextCameras[active] = facing
    const nextSeconds = [...clipSeconds]
    nextSeconds[active] = clipUrl ? seconds : null
    setClipSecondsStore((s) => ({ ...s, [template.id]: nextSeconds }))
    setCameraStore((s) => ({ ...s, [template.id]: nextCameras }))
    setClipStore((s) => ({ ...s, [template.id]: nextClips }))
    commit(result.next, result.nextActive)
  }

  const remove = (index: number) => {
    const old = slots[index]
    if (old) URL.revokeObjectURL(old)
    const oldClip = clips[index]
    if (oldClip) URL.revokeObjectURL(oldClip)
    const next = [...slots]
    next[index] = null
    const nextClips = [...clips]
    nextClips[index] = null
    const nextCameras = [...cameras]
    nextCameras[index] = null
    const nextSeconds = [...clipSeconds]
    nextSeconds[index] = null
    setClipSecondsStore((s) => ({ ...s, [template.id]: nextSeconds }))
    setCameraStore((s) => ({ ...s, [template.id]: nextCameras }))
    setClipStore((s) => ({ ...s, [template.id]: nextClips }))
    commit(next, index)
  }

  /** Releases every photo in the session, for all templates. */
  const clearAll = () => {
    Object.values(store).forEach((list) => list.forEach((url) => url && URL.revokeObjectURL(url)))
    Object.values(clipStore).forEach((list) => list.forEach((url) => url && URL.revokeObjectURL(url)))
    setStore({})
    setClipStore({})
    setCameraStore({})
    setClipSecondsStore({})
    setTimerStore({})
    setActive(0)
    setLastTimer(3)
    setCameraFacing('user')
  }

  return {
    clearAll,
    restore: (id: string, restored: { photos: Slots; clips: Slots; cameras: (CameraFacing | null)[]; timer: TimerSeconds }) => {
      setStore((s) => ({ ...s, [id]: restored.photos }))
      setClipStore((s) => ({ ...s, [id]: restored.clips }))
      setCameraStore((s) => ({ ...s, [id]: restored.cameras }))
      setTimerStore((s) => ({ ...s, [id]: restored.timer }))
      setClipSecondsStore((s) => ({ ...s, [id]: restored.clips.map((clip) => (clip ? restored.timer : null)) }))
    },
    slots,
    clips,
    cameras,
    timer,
    cameraFacing,
    setCameraFacing: rememberCameraFacing,
    /** How long the composition video runs: the longest clip, since the timer can change between photos. */
    videoSeconds: compositionSeconds(clips, clipSeconds, timer),
    setTimer: (value: TimerSeconds) => {
      setTimerStore((s) => ({ ...s, [template.id]: value }))
      setLastTimer(value)
    },
    hasMotion: clips.some(Boolean),
    active,
    filled,
    complete: filled === slots.length,
    select: setActive,
    place,
    placeCapture,
    remove,
  }
}

export type PhotoSession = ReturnType<typeof usePhotoSession>
