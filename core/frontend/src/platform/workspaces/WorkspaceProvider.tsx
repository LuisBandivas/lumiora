import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from '../../features/auth/authContext'
import { WorkspaceContext, type WorkspaceContextValue } from './workspaceContext'
import { listMyWorkspaces, type Workspace } from './workspacesApi'

const STORAGE_KEY = 'ephemora.workspace'
const LOAD_FAILED = 'Could not load your workspaces.'

function readStoredId() {
  try { return window.localStorage.getItem(STORAGE_KEY) } catch { return null }
}
function storeId(id: string) {
  try { window.localStorage.setItem(STORAGE_KEY, id) } catch { /* private mode: the choice just will not persist */ }
}

interface Loaded { userId: string; list: Workspace[]; error: string }

/** Loads the signed-in user's workspaces. Camera, editor and export never read this; it only feeds save destinations and the Business area. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(readStoredId)

  useEffect(() => {
    if (!userId) return
    let active = true
    listMyWorkspaces(userId)
      .then((list) => { if (active) setLoaded({ userId, list, error: '' }) })
      .catch((reason: unknown) => { if (active) setLoaded({ userId, list: [], error: reason instanceof Error ? reason.message : LOAD_FAILED }) })
    return () => { active = false }
  }, [userId])

  const refresh = useCallback(async () => {
    if (!userId) return
    try {
      const list = await listMyWorkspaces(userId)
      setLoaded({ userId, list, error: '' })
    } catch (reason) {
      const error = reason instanceof Error ? reason.message : LOAD_FAILED
      setLoaded((previous) => ({ userId, list: previous?.userId === userId ? previous.list : [], error }))
    }
  }, [userId])

  const setCurrent = useCallback((id: string) => { setCurrentId(id); storeId(id) }, [])

  const value = useMemo<WorkspaceContextValue>(() => {
    // Anything loaded for a different account (or while signed out) is ignored, so accounts never see each other's workspaces.
    const mine = userId && loaded?.userId === userId ? loaded : null
    const workspaces = mine?.list ?? []
    const businesses = workspaces.filter((workspace) => workspace.kind === 'business')
    return {
      workspaces,
      personal: workspaces.find((workspace) => workspace.kind === 'personal') ?? null,
      businesses,
      current: businesses.find((workspace) => workspace.id === currentId) ?? businesses[0] ?? null,
      loading: Boolean(userId) && mine === null,
      error: mine?.error ?? '',
      setCurrent,
      refresh,
    }
  }, [userId, loaded, currentId, setCurrent, refresh])

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}
