import type { CameraFacing, PhotoSession, TimerSeconds } from '../camera/usePhotoSession'
import type { EditSession, EditSettings } from '../editor/useEditSettings'
import type { Template } from '../templates/catalog'

const DB = 'ephemora-auth-return'
const KEY = 'export-draft'
export const RETURN_MARKER = 'ephemora-return-to-export'

interface Draft {
  templateId: string
  photos: (Blob | null)[]
  clips: (Blob | null)[]
  cameras: (CameraFacing | null)[]
  timer: TimerSeconds
  edits: EditSettings
  editAssets: [string, Blob][]
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason: unknown) => void) => void): Promise<T> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('drafts', mode)
    work(transaction.objectStore('drafts'), resolve, reject)
    transaction.oncomplete = () => db.close()
    transaction.onerror = () => { db.close(); reject(transaction.error) }
  })
}

const blobFor = async (url: string | null) => url ? (await fetch(url)).blob() : null

export async function preserveExport(template: Template, photos: PhotoSession, edits: EditSession) {
  const editUrls = [edits.settings.backgroundUrl, ...edits.settings.overlays.filter((item) => item.kind === 'image').map((item) => item.src)].filter((url): url is string => Boolean(url))
  const draft: Draft = {
    templateId: template.id,
    photos: await Promise.all(photos.slots.map(blobFor)),
    clips: await Promise.all(photos.clips.map(blobFor)),
    cameras: photos.cameras,
    timer: photos.videoSeconds,
    edits: edits.settings,
    editAssets: await Promise.all([...new Set(editUrls)].map(async (url) => [url, await (await fetch(url)).blob()] as [string, Blob])),
  }
  await withStore<void>('readwrite', (store, resolve, reject) => {
    const request = store.put(draft, KEY)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
  sessionStorage.setItem(RETURN_MARKER, '1')
}

export async function restoreExport(): Promise<{ templateId: string; photos: (string | null)[]; clips: (string | null)[]; cameras: (CameraFacing | null)[]; timer: TimerSeconds; edits: EditSettings } | null> {
  const draft = await withStore<Draft | null>('readonly', (store, resolve, reject) => {
    const request = store.get(KEY)
    request.onsuccess = () => resolve((request.result as Draft | undefined) ?? null)
    request.onerror = () => reject(request.error)
  })
  if (!draft) return null
  await withStore<void>('readwrite', (store, resolve, reject) => {
    const request = store.delete(KEY)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
  sessionStorage.removeItem(RETURN_MARKER)
  const urls = new Map(draft.editAssets.map(([url, blob]) => [url, URL.createObjectURL(blob)]))
  return {
    templateId: draft.templateId,
    photos: draft.photos.map((blob) => blob ? URL.createObjectURL(blob) : null),
    clips: draft.clips.map((blob) => blob ? URL.createObjectURL(blob) : null),
    cameras: draft.cameras,
    timer: draft.timer,
    edits: {
      ...draft.edits,
      backgroundUrl: draft.edits.backgroundUrl ? urls.get(draft.edits.backgroundUrl) ?? null : null,
      overlays: draft.edits.overlays.map((item) => item.kind === 'image' ? { ...item, src: urls.get(item.src) ?? item.src } : item),
    },
  }
}

export async function clearPendingExport() {
  sessionStorage.removeItem(RETURN_MARKER)
  await withStore<void>('readwrite', (store, resolve, reject) => {
    const request = store.delete(KEY)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}
