import { useEffect, useRef, useState } from 'react'
import type { EditSettings } from '../editor/useEditSettings'
import { findTemplate } from '../templates/catalog'
import { fromSnapshot, hasPhotos, isExpired, type PhotoState, type RestoredSession } from './sessionSnapshot'
import { browserSessionStore, type SessionStore } from './sessionStore'

/** How long to wait after the last change before saving, so a burst of edits is one write. */
export const SAVE_DELAY_MS = 1500

export const SAVE_PROBLEM_MESSAGE =
  'Your photos could not be kept for your next visit (this browser’s storage is full or blocked). They are still here for now.'

interface Options {
  photos: PhotoState<string>
  edits: EditSettings
  templateId: string
  /** Puts a restored session into the app: template, photos and edits. */
  onRestore: (session: RestoredSession) => void
  /** True when something else (the return from sign-in) is already restoring the session. */
  skipRestore?: boolean
  store?: SessionStore
}

/**
 * Keeps the in-progress session on this device so a refresh or a closed tab does not lose the photos, and puts it
 * back on the next visit. Photos never leave the browser. Two rules keep it safe:
 *  - nothing is saved or deleted until the restore attempt has finished, so an empty page can never overwrite a
 *    saved session that has not been loaded yet;
 *  - a session with no photos is not kept: emptying it (Start over) deletes what was saved.
 */
export function useSessionPersistence({ photos, edits, templateId, onRestore, skipRestore = false, store = browserSessionStore }: Options) {
  const [ready, setReady] = useState(false)
  const [restoredAt, setRestoredAt] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const started = useRef(false)
  const onRestoreRef = useRef(onRestore)
  useEffect(() => { onRestoreRef.current = onRestore })
  const keep = hasPhotos(photos)

  useEffect(() => {
    // Restoring is a one-time startup step (and effects run twice in development).
    if (started.current) return
    started.current = true
    void (async () => {
      try {
        if (!skipRestore) {
          const snapshot = await store.load()
          if (snapshot && isExpired(snapshot.savedAt, Date.now())) {
            await store.clear()
          } else if (snapshot) {
            const restored = fromSnapshot(snapshot, URL.createObjectURL, (id) => findTemplate(id)?.photoCount)
            if (restored) {
              onRestoreRef.current(restored)
              setRestoredAt(snapshot.savedAt)
            } else {
              await store.clear()
            }
          }
        }
        // Restore and ready are set together, so the first save sees the restored session, not the empty one.
        setReady(true)
      } catch (error) {
        // Saving stays off for this visit: if the saved session could not be read, overwriting or deleting it would
        // destroy something that may still be fine. (Browsers that block storage also land here.)
        console.warn('Could not restore the saved session; it will be left alone.', error)
      }
    })()
    // Startup only; the options are read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Emptying the session (Start over) deletes the saved copy. Runs when the session becomes empty, not on every edit.
  useEffect(() => {
    if (ready && !keep) void store.clear().catch(() => undefined)
  }, [ready, keep, store])

  useEffect(() => {
    if (!ready || !keep) return
    const timer = window.setTimeout(() => {
      store.save(photos, edits, templateId).then(
        () => setProblem(null),
        (error: unknown) => {
          console.warn('Could not save the session.', error)
          setProblem(SAVE_PROBLEM_MESSAGE)
        },
      )
    }, SAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [ready, keep, photos, edits, templateId, store])

  return {
    /** When the restored session was saved, or null if nothing was restored this visit. */
    restoredAt,
    dismissRestored: () => setRestoredAt(null),
    problem,
    /** Deletes the saved copy now (Start over, Clear saved photos). */
    clear: () => store.clear().catch(() => undefined),
  }
}
