import type { CameraFacing, TimerSeconds } from '../camera/usePhotoSession'
import type { EditSettings } from '../editor/useEditSettings'

/**
 * Everything the photo session holds, per template ID. `T` is a string (a temporary object URL) while the app is
 * running and a Blob when the session is saved, because object URLs do not survive closing the page.
 */
export interface PhotoState<T> {
  slots: Record<string, (T | null)[]>
  clips: Record<string, (T | null)[]>
  cameras: Record<string, (CameraFacing | null)[]>
  clipSeconds: Record<string, (TimerSeconds | null)[]>
  timers: Record<string, TimerSeconds>
  lastTimer: TimerSeconds
  lastFilledId: string | null
  cameraFacing: CameraFacing
}

export interface SessionSnapshot {
  version: 1
  savedAt: number
  templateId: string
  photos: PhotoState<Blob>
  edits: EditSettings
  /** Images the edits point at (a custom background or sticker), keyed by the URL the edits use. */
  editAssets: [string, Blob][]
}

/** A saved session is forgotten after this long, so photos do not linger on a shared computer. */
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export const isExpired = (savedAt: number, now: number) => now - savedAt > SESSION_MAX_AGE_MS

/** Whether the session holds any photo on any template. Only then is there anything worth keeping. */
export const hasPhotos = (state: PhotoState<unknown>) => Object.values(state.slots).some((slots) => slots.some(Boolean))

async function mapList<A, B>(list: (A | null)[], fn: (value: A) => Promise<B>): Promise<(B | null)[]> {
  return Promise.all(list.map((item) => (item === null ? null : fn(item))))
}

async function mapRecord<A, B>(record: Record<string, (A | null)[]>, fn: (value: A) => Promise<B>) {
  const entries = await Promise.all(Object.entries(record).map(async ([id, list]) => [id, await mapList(list, fn)] as const))
  return Object.fromEntries(entries)
}

/** The image URLs the edits depend on, without duplicates. */
const editImageUrls = (edits: EditSettings) =>
  [...new Set([edits.backgroundUrl, ...edits.overlays.flatMap((item) => (item.kind === 'image' ? [item.src] : []))].filter((url): url is string => Boolean(url)))]

/** Turns the live session into something that can be stored. `toBlob` reads the bytes behind an object URL. */
export async function toSnapshot(
  photos: PhotoState<string>,
  edits: EditSettings,
  templateId: string,
  toBlob: (url: string) => Promise<Blob>,
  now: number,
): Promise<SessionSnapshot> {
  return {
    version: 1,
    savedAt: now,
    templateId,
    photos: {
      ...photos,
      slots: await mapRecord(photos.slots, toBlob),
      clips: await mapRecord(photos.clips, toBlob),
    },
    edits,
    editAssets: await Promise.all(editImageUrls(edits).map(async (url) => [url, await toBlob(url)] as [string, Blob])),
  }
}

export interface RestoredSession {
  templateId: string
  photos: PhotoState<string>
  edits: EditSettings
}

/**
 * Turns a stored snapshot back into a live session. `slotCountFor` says how many photo slots a template has now: the
 * catalog can change between visits, so data for a template that no longer exists, or whose slot count changed, is
 * dropped rather than shown in the wrong shape. Returns null when nothing usable is left.
 */
export function fromSnapshot(
  snapshot: SessionSnapshot,
  toUrl: (blob: Blob) => string,
  slotCountFor: (templateId: string) => number | undefined,
): RestoredSession | null {
  if (snapshot.version !== 1) return null
  const usable = (id: string, list: unknown[] | undefined) => Array.isArray(list) && list.length === slotCountFor(id)
  const keep = <T,>(record: Record<string, T[]>) =>
    Object.fromEntries(Object.entries(record ?? {}).filter(([id, list]) => usable(id, snapshot.photos.slots[id]) && usable(id, list)))
  const convert = (record: Record<string, (Blob | null)[]>) =>
    Object.fromEntries(Object.entries(keep(record)).map(([id, list]) => [id, list.map((blob) => (blob ? toUrl(blob) : null))]))

  const slots = convert(snapshot.photos.slots)
  if (!Object.values(slots).some((list) => list.some(Boolean))) return null
  const urls = new Map(snapshot.editAssets.map(([url, blob]) => [url, toUrl(blob)]))
  const lastFilledId = snapshot.photos.lastFilledId && snapshot.photos.lastFilledId in slots ? snapshot.photos.lastFilledId : null
  // The template that was open, unless it no longer exists; then one that still has photos.
  const withPhotos = Object.keys(slots).filter((id) => slots[id].some(Boolean))
  const templateId = slotCountFor(snapshot.templateId) !== undefined ? snapshot.templateId : lastFilledId ?? withPhotos[0]

  return {
    templateId,
    photos: {
      slots,
      clips: convert(snapshot.photos.clips),
      cameras: keep(snapshot.photos.cameras),
      clipSeconds: keep(snapshot.photos.clipSeconds),
      timers: snapshot.photos.timers,
      lastTimer: snapshot.photos.lastTimer,
      lastFilledId,
      cameraFacing: snapshot.photos.cameraFacing,
    },
    edits: {
      ...snapshot.edits,
      backgroundUrl: snapshot.edits.backgroundUrl ? urls.get(snapshot.edits.backgroundUrl) ?? null : null,
      overlays: snapshot.edits.overlays.map((item) => (item.kind === 'image' ? { ...item, src: urls.get(item.src) ?? item.src } : item)),
    },
  }
}
