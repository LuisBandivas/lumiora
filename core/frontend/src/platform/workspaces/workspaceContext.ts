import { createContext, useContext } from 'react'
import type { Workspace } from './workspacesApi'

export interface WorkspaceContextValue {
  /** Personal workspace plus every business workspace the signed-in user belongs to. Empty when signed out. */
  workspaces: Workspace[]
  personal: Workspace | null
  businesses: Workspace[]
  /** The business workspace currently being managed, or null if the user has none. */
  current: Workspace | null
  loading: boolean
  error: string
  setCurrent: (workspaceId: string) => void
  refresh: () => Promise<void>
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function useWorkspaces() {
  const context = useContext(WorkspaceContext)
  if (!context) throw new Error('useWorkspaces must be used inside WorkspaceProvider')
  return context
}
