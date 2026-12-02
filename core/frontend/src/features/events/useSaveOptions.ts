import { useEffect, useState } from 'react'
import { can } from '../../platform/workspaces/permissions'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import { buildSaveOptions, listSaveTargets, type SaveOption } from './eventsApi'

const PERSONAL_ONLY: SaveOption[] = [{ id: 'personal', label: 'My gallery', destination: { kind: 'personal' } }]

/**
 * Where a finished image can be saved. My gallery is always available; active events appear only for people who can
 * upload to them. If the lookup fails or is slow, the answer stays "My gallery", so saving never waits on business data.
 */
export function useSaveOptions(): SaveOption[] {
  const { businesses } = useWorkspaces()
  const writable = businesses.filter((workspace) => can(workspace.role, 'content.write'))
  const key = writable.map((workspace) => workspace.id).join(',')
  const [loaded, setLoaded] = useState<{ key: string; options: SaveOption[] } | null>(null)

  useEffect(() => {
    if (!key) return
    let active = true
    const eligible = businesses.filter((workspace) => can(workspace.role, 'content.write'))
    listSaveTargets(eligible.map((workspace) => workspace.id))
      .then(({ events, folderIds }) => { if (active) setLoaded({ key, options: buildSaveOptions(eligible, events, folderIds) }) })
      .catch(() => { if (active) setLoaded({ key, options: PERSONAL_ONLY }) })
    return () => { active = false }
  }, [key, businesses])

  return key && loaded?.key === key ? loaded.options : PERSONAL_ONLY
}
