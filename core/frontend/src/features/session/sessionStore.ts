import type { EditSettings } from '../editor/useEditSettings'
import { toSnapshot, type PhotoState, type SessionSnapshot } from './sessionSnapshot'

/**
 * Where the in-progress session is kept between visits: this browser's own IndexedDB, never a server. The interface
 * lets tests and the persistence hook use an in-memory version.
 */
export interface SessionStore {
  load(): Promise<SessionSnapshot | null>
  save(photos: PhotoState<string>, edits: EditSettings, templateId: string): Promise<void>
  clear(): Promise<void>
}

const DB_NAME = 'ephemora-session'
const STORE = 'session'
const KEY = 'current'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser does not allow saving a session.'))
      return
    }
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode)
      const request = work(transaction.objectStore(STORE))
      // A write is only durable once its transaction completes, not when the request succeeds.
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error ?? new Error('The session could not be saved.'))
    })
  } finally {
    db.close()
  }
}

// Object URL -> its bytes. Saving happens after every edit, and photos do not change between edits, so each is read
// once. Object URLs are never reused for different bytes, so the cache cannot go stale.
const bytes = new Map<string, Promise<Blob>>()
function blobFor(url: string) {
  let found = bytes.get(url)
  if (!found) {
    found = fetch(url).then((response) => response.blob())
    found.catch(() => bytes.delete(url))
    bytes.set(url, found)
  }
  return found
}

export const browserSessionStore: SessionStore = {
  async load() {
    return (await run('readonly', (store) => store.get(KEY) as IDBRequest<SessionSnapshot | undefined>)) ?? null
  },
  async save(photos, edits, templateId) {
    const snapshot = await toSnapshot(photos, edits, templateId, blobFor, Date.now())
    await run('readwrite', (store) => store.put(snapshot, KEY))
  },
  async clear() {
    await run('readwrite', (store) => store.delete(KEY))
  },
}
