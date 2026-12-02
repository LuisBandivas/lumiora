import { useEffect, useMemo, useState } from 'react'
import { can } from '../../platform/workspaces/permissions'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import { buildSaveOptions, listSaveTargets, personalOption, type SaveOption } from './eventsApi'

/**
 * Where a finished image can be saved. My gallery is always available; active events appear only for people who can
 * upload to them. If a lookup fails or is slow, the answer stays "My gallery" (under the older path when the personal
 * workspace is not known yet), so saving never waits on business or workspace data.
 */
export function useSaveOptions(): SaveOption[] {
  const { businesses, personal } = useWorkspaces()
  const personalId = personal?.id
  const personalOnly = useMemo(() => [personalOption(personalId)], [personalId])
  const writable = businesses.filter((workspace) => can(workspace.role, 'content.write'))
  const key = `${personalId ?? ''}|${writable.map((workspace) => workspace.id).join(',')}`
  const [loaded, setLoaded] = useState<{ key: string; options: SaveOption[] } | null>(null)

  useEffect(() => {
    const eligible = businesses.filter((workspace) => can(workspace.role, 'content.write'))
    if (eligible.length === 0) return
    let active = true
    listSaveTargets(eligible.map((workspace) => workspace.id))
      .then(({ events, folderIds }) => { if (active) setLoaded({ key, options: buildSaveOptions(eligible, events, folderIds, personalId) }) })
      .catch(() => { if (active) setLoaded({ key, options: personalOnly }) })
    return () => { active = false }
  }, [key, businesses, personalId, personalOnly])

  return loaded?.key === key ? loaded.options : personalOnly
}
