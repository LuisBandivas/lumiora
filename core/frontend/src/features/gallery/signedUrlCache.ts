// Caches signed URLs per storage path and signs only the missing ones in a single batch call.
export type BatchSigner = (paths: string[]) => Promise<Map<string, string>>

const EXPIRY_MARGIN_MS = 60_000

export function createSignedUrlCache(sign: BatchSigner, ttlMs: number, now: () => number = Date.now) {
  const entries = new Map<string, { url: string; expires: number }>()
  const inflight = new Map<string, Promise<string | undefined>>()

  const fresh = (path: string) => {
    const hit = entries.get(path)
    return hit && hit.expires - EXPIRY_MARGIN_MS > now() ? hit.url : undefined
  }

  return {
    peek: fresh,
    async resolve(paths: string[]) {
      const result = new Map<string, string>()
      const missing: string[] = []
      const waiting: Promise<void>[] = []
      for (const path of new Set(paths)) {
        const url = fresh(path)
        if (url) { result.set(path, url); continue }
        const pending = inflight.get(path)
        if (pending) waiting.push(pending.then((value) => { if (value) result.set(path, value) }))
        else missing.push(path)
      }
      if (missing.length) {
        const batch = sign(missing)
        for (const path of missing) {
          inflight.set(path, batch.then((signed) => signed.get(path)).catch(() => undefined))
        }
        try {
          const signed = await batch
          for (const path of missing) {
            const url = signed.get(path)
            if (url) { entries.set(path, { url, expires: now() + ttlMs }); result.set(path, url) }
          }
        } catch { /* leave missing; callers fall back to a placeholder */ }
        finally { for (const path of missing) inflight.delete(path) }
      }
      await Promise.all(waiting)
      return result
    },
    forget(paths: string[]) { for (const path of paths) entries.delete(path) },
    clear() { entries.clear() },
  }
}
