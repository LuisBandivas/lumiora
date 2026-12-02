// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSaveOptions } from './useSaveOptions'
import { listSaveTargets } from './eventsApi'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import type { Workspace } from '../../platform/workspaces/workspacesApi'

vi.mock('../../platform/workspaces/workspaceContext', () => ({ useWorkspaces: vi.fn() }))
vi.mock('./eventsApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('./eventsApi')>()), listSaveTargets: vi.fn() }))

const personal: Workspace = { id: 'pw-1', kind: 'personal', name: 'Personal', role: 'owner' }
const studio: Workspace = { id: 'ws-1', kind: 'business', name: 'Studio', role: 'operator' }
const viewerCo: Workspace = { id: 'ws-2', kind: 'business', name: 'Viewer Co', role: 'viewer' }

function setup(personalWorkspace: Workspace | null, businesses: Workspace[]) {
  // A stable array, as the real provider gives, so the hook's effect does not run on every render.
  vi.mocked(useWorkspaces).mockReturnValue({ personal: personalWorkspace, businesses } as never)
  return renderHook(() => useSaveOptions())
}

beforeEach(() => vi.resetAllMocks())

describe('useSaveOptions', () => {
  it('offers My gallery under the personal workspace when it is known', () => {
    const { result } = setup(personal, [])
    expect(result.current).toEqual([{ id: 'personal', label: 'My gallery', destination: { kind: 'personal', workspaceId: 'pw-1' } }])
    expect(listSaveTargets).not.toHaveBeenCalled()
  })

  it('still offers My gallery, with the older path as the fallback, when the workspace list is not available', () => {
    const { result } = setup(null, [])
    expect(result.current).toEqual([{ id: 'personal', label: 'My gallery', destination: { kind: 'personal' } }])
  })

  it('does not look up events for a workspace where the person cannot upload', () => {
    setup(personal, [viewerCo])
    expect(listSaveTargets).not.toHaveBeenCalled()
  })

  it('adds the active events of workspaces where the person can upload', async () => {
    vi.mocked(listSaveTargets).mockResolvedValue({
      events: [{ id: 'e1', workspace_id: 'ws-1', name: 'Wedding', event_date: null, client_name: null, status: 'active', created_at: '2026-12-01T00:00:00Z' }],
      folderIds: new Map([['e1', 'f1']]),
    })
    const { result } = setup(personal, [studio, viewerCo])
    await waitFor(() => expect(result.current).toHaveLength(2))
    expect(listSaveTargets).toHaveBeenCalledWith(['ws-1'])
    expect(result.current[0].destination).toEqual({ kind: 'personal', workspaceId: 'pw-1' })
    expect(result.current[1]).toMatchObject({ id: 'e1', label: 'Wedding · Studio', destination: { kind: 'event', workspaceId: 'ws-1', folderId: 'f1' } })
  })

  it('falls back to My gallery alone when the event lookup fails', async () => {
    vi.mocked(listSaveTargets).mockRejectedValue(new Error('network down'))
    const { result } = setup(personal, [studio])
    await waitFor(() => expect(listSaveTargets).toHaveBeenCalled())
    expect(result.current).toEqual([{ id: 'personal', label: 'My gallery', destination: { kind: 'personal', workspaceId: 'pw-1' } }])
  })
})
