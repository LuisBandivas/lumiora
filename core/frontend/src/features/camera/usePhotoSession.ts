import { useCallback, useMemo, useState } from 'react'
import type { Template } from '../templates/catalog'
import type { PhotoState } from '../session/sessionSnapshot'
import { findTemplate } from '../templates/catalog'
import { carryMessage, carryPhotos, swapSlotData } from './carryPhotos'
import { compositionSeconds } from './clipDuration'

/** A filled slot holds an object URL for a photo that exists only in this browser. */
export type Slots = (string | null)[]
export type TimerSeconds = 0 | 3 | 5
export type CameraFacing = 'user' | 'environment'

/**
 * Fills the active slot first, then the remaining empty slots in order.
 * `discarded` lists URLs that found no slot; `replaced` lists URLs that were overwritten.
 */
export function placePhotos(slots: Slots, active: number, urls: string[], locked: readonly number[] = []) {
  // A locked slot belongs to someone else (the other half of a duet frame) and never receives a photo.
  const open = (i: number) => !locked.includes(i)
  const order = [...(open(active) ? [active] : []), ...slots.map((_, i) => i).filter((i) => i !== active && slots[i] === null && open(i))]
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
  const nextEmpty = next.findIndex((u, i) => u === null && open(i))
  return {
    next,
    nextActive: nextEmpty === -1 ? active : nextEmpty,
    placed: urls.length - discarded.length,
    discarded,
    replaced,
  }
}

const NO_LOCKED_SLOTS: readonly number[] = []

// `locked` slots belong to someone else (the other half of a duet frame): they take no photo, cannot be removed or
// swapped, and do not count towards "complete". A locked slot may already hold a photo, put there with `restore`.
// Photos are stored per template ID, so switching template neither loses photos nor mismatches
// slot counts. carryOver() moves them to the new template when the person continues (docs/FEATURES.md).
export function usePhotoSession(template: Template, locked: readonly number[] = NO_LOCKED_SLOTS) {
  const [store, setStore] = useState<Record<string, Slots>>({})
  const [clipStore, setClipStore] = useState<Record<string, Slots>>({})
  const [cameraStore, setCameraStore] = useState<Record<string, (CameraFacing | null)[]>>({})
  const [timerStore, setTimerStore] = useState<Record<string, TimerSeconds>>({})
  // The timer each clip was recorded with, per slot. The timer can change between photos.
  const [clipSecondsStore, setClipSecondsStore] = useState<Record<string, (TimerSeconds | null)[]>>({})
  const [lastTimer, setLastTimer] = useState<TimerSeconds>(3)
  // The template that last held photos, so a change of template can bring them along (see carryOver).
  const [lastFilledId, setLastFilledId] = useState<string | null>(null)
  const [carryNotice, setCarryNotice] = useState<string | null>(null)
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
  const firstOpen = Math.max(0, slots.findIndex((_, i) => !locked.includes(i)))
  const clamped = Math.min(activeRaw, template.photoCount - 1)
  const active = locked.includes(clamped) ? firstOpen : clamped
  const filled = slots.filter(Boolean).length
  /** Slots this person fills, and how many of those are still empty. */
  const mine = slots.filter((_, i) => !locked.includes(i)).length
  const mineFilled = slots.filter((url, i) => url && !locked.includes(i)).length

  /** Everything the session holds, for saving it between visits (see features/session). */
  const state = useMemo<PhotoState<string>>(
    () => ({ slots: store, clips: clipStore, cameras: cameraStore, clipSeconds: clipSecondsStore, timers: timerStore, lastTimer, lastFilledId, cameraFacing }),
    [store, clipStore, cameraStore, clipSecondsStore, timerStore, lastTimer, lastFilledId, cameraFacing],
  )

  /** Replaces the whole session with a restored one and selects the first empty slot of the template that is open. */
  const hydrate = (next: PhotoState<string>, openTemplateId: string) => {
    setStore(next.slots)
    setClipStore(next.clips)
    setCameraStore(next.cameras)
    setClipSecondsStore(next.clipSeconds)
    setTimerStore(next.timers)
    setLastTimer(next.lastTimer)
    setLastFilledId(next.lastFilledId)
    setCameraFacing(next.cameraFacing)
    setCarryNotice(null)
    const empty = next.slots[openTemplateId]?.findIndex((slot) => slot === null) ?? -1
    setActive(empty === -1 ? 0 : empty)
  }

  const commit = (next: Slots, nextActive: number) => {
    setStore((s) => ({ ...s, [template.id]: next }))
    setActive(nextActive)
    setLastFilledId((previous) => (next.some(Boolean) ? template.id : previous === template.id ? null : previous))
  }

  /**
   * Called when the person continues with a template. If it has no photos yet and photos exist on the template they
   * were using, those photos move across in order (see carryPhotos). Returns whether anything moved.
   */
  const carryOver = () => {
    if (locked.length > 0 || filled > 0 || !lastFilledId || lastFilledId === template.id) return false
    const sourceTemplate = findTemplate(lastFilledId)
    const sourcePhotos = store[lastFilledId]
    if (!sourceTemplate || !sourcePhotos?.some(Boolean)) return false
    const blank = <T,>(): (T | null)[] => Array.from({ length: sourceTemplate.photoCount }, () => null)
    const result = carryPhotos(
      {
        photos: sourcePhotos,
        clips: clipStore[lastFilledId] ?? blank<string>(),
        cameras: cameraStore[lastFilledId] ?? blank<CameraFacing>(),
        seconds: clipSecondsStore[lastFilledId] ?? blank<TimerSeconds>(),
      },
      template.photoCount,
    )
    const from = lastFilledId
    setStore((s) => ({ ...s, [from]: result.remaining.photos, [template.id]: result.moved.photos }))
    setClipStore((s) => ({ ...s, [from]: result.remaining.clips, [template.id]: result.moved.clips }))
    setCameraStore((s) => ({ ...s, [from]: result.remaining.cameras, [template.id]: result.moved.cameras }))
    setClipSecondsStore((s) => ({ ...s, [from]: result.remaining.seconds, [template.id]: result.moved.seconds }))
    const nextEmpty = result.moved.photos.findIndex((photo) => photo === null)
    setActive(nextEmpty === -1 ? 0 : nextEmpty)
    setLastFilledId(template.id)
    setCarryNotice(carryMessage({
      movedCount: result.movedCount,
      leftOutCount: result.leftOutCount,
      targetSlots: template.photoCount,
      sourceName: sourceTemplate.name,
      targetName: template.name,
    }))
    return true
  }

  /** Fills the active slot first, then the remaining empty slots. Returns how many were placed. */
  const place = (urls: string[]) => {
    const result = placePhotos(slots, active, urls, locked)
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
    const result = placePhotos(slots, active, [photoUrl], locked)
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
    if (locked.includes(index)) return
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

  /** Swaps two slots of this template; the photo that moved stays selected so the same control can keep moving it. */
  const swap = (a: number, b: number) => {
    const last = slots.length - 1
    if (a === b || a < 0 || b < 0 || a > last || b > last || locked.includes(a) || locked.includes(b)) return
    const next = swapSlotData({ photos: slots, clips, cameras, seconds: clipSeconds }, a, b)
    setStore((s) => ({ ...s, [template.id]: next.photos }))
    setClipStore((s) => ({ ...s, [template.id]: next.clips }))
    setCameraStore((s) => ({ ...s, [template.id]: next.cameras }))
    setClipSecondsStore((s) => ({ ...s, [template.id]: next.seconds }))
    setActive(b)
  }

  /** Empties this template's slots so every photo can be taken again. */
  const retakeAll = () => {
    ;[...slots, ...clips].forEach((url, i) => { if (url && !locked.includes(i % slots.length)) URL.revokeObjectURL(url) })
    // A locked slot keeps what it holds: it is the other person's half.
    const blank = () => Array.from({ length: template.photoCount }, () => null)
    const keep = (list: Slots) => list.map((url, i) => (locked.includes(i) ? url : null))
    setStore((s) => ({ ...s, [template.id]: keep(slots) }))
    setClipStore((s) => ({ ...s, [template.id]: keep(clips) }))
    setCameraStore((s) => ({ ...s, [template.id]: blank() }))
    setClipSecondsStore((s) => ({ ...s, [template.id]: blank() }))
    setLastFilledId((previous) => (previous === template.id && !slots.some((url, i) => url && locked.includes(i)) ? null : previous))
    setActive(firstOpen)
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
    setLastFilledId(null)
    setCarryNotice(null)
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
      setLastFilledId(id)
    },
    swap,
    retakeAll,
    state,
    hydrate,
    carryOver,
    carryNotice,
    dismissCarryNotice: () => setCarryNotice(null),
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
    locked,
    mine,
    mineFilled,
    complete: mineFilled === mine,
    select: setActive,
    place,
    placeCapture,
    remove,
  }
}

export type PhotoSession = ReturnType<typeof usePhotoSession>
