import { useCallback, useEffect, useState } from 'react'
import { fetchMyBusinessAccess, type BusinessAccess } from '../../platform/workspaces/businessAccessApi'

const LOAD_FAILED = 'Could not check your business access.'

interface Loaded { userId: string; access: BusinessAccess | null; error: string }

/** Loads the signed-in person's business access. Only the Business page uses it; capture, editing and export never do. */
export function useBusinessAccess(userId: string | null) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    if (!userId) return
    let active = true
    fetchMyBusinessAccess()
      .then((access) => { if (active) setLoaded({ userId, access, error: '' }) })
      .catch((reason: unknown) => { if (active) setLoaded({ userId, access: null, error: reason instanceof Error ? reason.message : LOAD_FAILED }) })
    return () => { active = false }
  }, [userId])

  const refresh = useCallback(async () => {
    if (!userId) return
    try {
      setLoaded({ userId, access: await fetchMyBusinessAccess(), error: '' })
    } catch (reason) {
      setLoaded({ userId, access: null, error: reason instanceof Error ? reason.message : LOAD_FAILED })
    }
  }, [userId])

  // Anything loaded for another account is ignored, so accounts never see each other's state.
  const mine = userId && loaded?.userId === userId ? loaded : null
  return { access: mine?.access ?? null, error: mine?.error ?? '', loading: Boolean(userId) && mine === null, refresh }
}
