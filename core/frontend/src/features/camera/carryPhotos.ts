import type { CameraFacing, Slots, TimerSeconds } from './usePhotoSession'

/** Everything stored per slot for one template. All four lists have the template's slot count. */
export interface SlotData {
  photos: Slots
  clips: Slots
  cameras: (CameraFacing | null)[]
  seconds: (TimerSeconds | null)[]
}

const emptySlots = (count: number): SlotData => ({
  photos: Array.from({ length: count }, () => null),
  clips: Array.from({ length: count }, () => null),
  cameras: Array.from({ length: count }, () => null),
  seconds: Array.from({ length: count }, () => null),
})

/**
 * Moves a person's photos from the template they were using to a new one. Filled slots keep their order and fill the
 * new template from the first slot. Photos that do not fit stay where they were, so nothing is lost and switching back
 * finds them. Photos are moved, not copied, because each photo's temporary URL must have exactly one owner.
 */
export function carryPhotos(source: SlotData, targetSlots: number) {
  const filled = source.photos.flatMap((photo, index) => (photo ? [index] : []))
  const moving = filled.slice(0, targetSlots)
  const moved = emptySlots(targetSlots)
  const remaining: SlotData = {
    photos: [...source.photos],
    clips: [...source.clips],
    cameras: [...source.cameras],
    seconds: [...source.seconds],
  }
  moving.forEach((from, to) => {
    moved.photos[to] = source.photos[from]
    moved.clips[to] = source.clips[from]
    moved.cameras[to] = source.cameras[from]
    moved.seconds[to] = source.seconds[from]
    remaining.photos[from] = null
    remaining.clips[from] = null
    remaining.cameras[from] = null
    remaining.seconds[from] = null
  })
  return { moved, remaining, movedCount: moving.length, leftOutCount: filled.length - moving.length }
}

/**
 * Swaps two slots, with each photo's clip, camera and clip length travelling with it. Swapping with an empty slot
 * moves the photo there. Returns new lists and leaves the input alone.
 */
export function swapSlotData(data: SlotData, a: number, b: number): SlotData {
  const swapIn = <T,>(list: T[]) => {
    const next = [...list]
    ;[next[a], next[b]] = [next[b], next[a]]
    return next
  }
  return { photos: swapIn(data.photos), clips: swapIn(data.clips), cameras: swapIn(data.cameras), seconds: swapIn(data.seconds) }
}

const photosWord =(count: number) => (count === 1 ? '1 photo' : `${count} photos`)

/** What to tell the person after their photos changed template. */
export function carryMessage(options: { movedCount: number; leftOutCount: number; targetSlots: number; sourceName: string; targetName: string }) {
  const { movedCount, leftOutCount, targetSlots, sourceName, targetName } = options
  if (leftOutCount > 0) {
    return `${targetName} holds ${photosWord(targetSlots)}, so ${movedCount} came along and ${leftOutCount} stayed on ${sourceName}. Switch back to ${sourceName} to use ${leftOutCount === 1 ? 'it' : 'them'}.`
  }
  const spare = targetSlots - movedCount
  const base = `Your ${photosWord(movedCount)} came with you to ${targetName}.`
  return spare > 0 ? `${base} ${spare === 1 ? '1 slot is' : `${spare} slots are`} left to fill.` : base
}
