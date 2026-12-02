// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BusinessPage } from './BusinessPage'
import { useAuth } from '../../features/auth/authContext'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import type { WorkspaceContextValue } from '../../platform/workspaces/workspaceContext'
import * as api from '../../platform/workspaces/workspacesApi'
import type { Workspace } from '../../platform/workspaces/workspacesApi'

vi.mock('../../features/auth/authContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../platform/workspaces/workspaceContext', () => ({ useWorkspaces: vi.fn() }))
vi.mock('../../platform/workspaces/workspacesApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../platform/workspaces/workspacesApi')>()),
  createBusinessWorkspace: vi.fn(),
}))
vi.mock('../../features/events/EventsPanel', () => ({ EventsPanel: ({ workspace }: { workspace: Workspace }) => <p>events of {workspace.name}</p> }))
vi.mock('../../features/events/LinksPanel', () => ({ LinksPanel: ({ workspace }: { workspace: Workspace }) => <p>links of {workspace.name}</p> }))
vi.mock('../../features/team/TeamPanel', () => ({ TeamPanel: ({ workspace }: { workspace: Workspace }) => <p>team of {workspace.name}</p> }))
vi.mock('../../features/team/SettingsPanel', () => ({ SettingsPanel: ({ workspace }: { workspace: Workspace }) => <p>settings of {workspace.name}</p> }))

const biz = (id: string, name: string, role: Workspace['role'] = 'owner'): Workspace => ({ id, kind: 'business', name, role })
const setup = (over: Partial<WorkspaceContextValue> = {}, signedIn = true) => {
  const value: WorkspaceContextValue = {
    workspaces: [], personal: null, businesses: [], current: null, loading: false, error: '',
    setCurrent: vi.fn(), refresh: vi.fn().mockResolvedValue(undefined), ...over,
  }
  vi.mocked(useWorkspaces).mockReturnValue(value)
  vi.mocked(useAuth).mockReturnValue({ user: signedIn ? ({ id: 'me', email: 'me@x.test' } as never) : null, loading: false } as never)
  const onLogin = vi.fn()
  render(<BusinessPage onLogin={onLogin} onGallery={vi.fn()} />)
  return { value, onLogin }
}

beforeEach(() => vi.resetAllMocks())

describe('BusinessPage states', () => {
  it('invites a signed-out visitor to sign in', async () => {
    const { onLogin } = setup({}, false)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign in' }))
    expect(onLogin).toHaveBeenCalled()
  })

  it('shows a load failure with a retry', async () => {
    const { value } = setup({ error: 'Could not load your workspaces.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load your workspaces.')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(value.refresh).toHaveBeenCalled()
  })

  it('walks a first-time user through creating a workspace', async () => {
    vi.mocked(api.createBusinessWorkspace).mockResolvedValue('new-id')
    const user = userEvent.setup()
    const { value } = setup()
    expect(screen.getByRole('heading', { name: 'Run photo booths with a team' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create workspace' })).toBeDisabled()
    await user.type(screen.getByLabelText('Business name'), 'Golden Hour Booths')
    await user.click(screen.getByRole('button', { name: 'Create workspace' }))
    expect(api.createBusinessWorkspace).toHaveBeenCalledWith('Golden Hour Booths')
    expect(value.setCurrent).toHaveBeenCalledWith('new-id')
    expect(value.refresh).toHaveBeenCalled()
  })

  it('shows the error when creating a workspace fails', async () => {
    vi.mocked(api.createBusinessWorkspace).mockRejectedValue(new Error('Name must be 1 to 80 characters'))
    const user = userEvent.setup()
    setup()
    await user.type(screen.getByLabelText('Business name'), 'x')
    await user.click(screen.getByRole('button', { name: 'Create workspace' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Name must be 1 to 80 characters')
  })
})

describe('BusinessPage with a workspace', () => {
  const current = biz('w1', 'Booth Co', 'admin')
  const open = (extra: Partial<WorkspaceContextValue> = {}) => setup({ businesses: [current], current, ...extra })

  it('opens on Events and says which role you hold, with the right article', () => {
    open()
    expect(screen.getByRole('heading', { name: 'Booth Co' })).toBeInTheDocument()
    expect(screen.getByText('events of Booth Co')).toBeInTheDocument()
    expect(screen.getByText(/You are an admin here/)).toBeInTheDocument()
  })

  it('uses "a" for roles that start with a consonant', () => {
    setup({ businesses: [biz('w1', 'Booth Co', 'viewer')], current: biz('w1', 'Booth Co', 'viewer') })
    expect(screen.getByText(/You are a viewer here/)).toBeInTheDocument()
  })

  it('changes section with the mouse', async () => {
    open()
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Team' }))
    expect(screen.getByText('team of Booth Co')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Team' })).toHaveAttribute('aria-selected', 'true')
  })

  it('changes section with the arrow, Home and End keys, keeping one tab stop', async () => {
    const user = userEvent.setup()
    open()
    screen.getByRole('tab', { name: 'Events' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Links' })).toHaveFocus()
    expect(screen.getByText('links of Booth Co')).toBeInTheDocument()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Team' })).toHaveFocus()
    expect(screen.getByText('team of Booth Co')).toBeInTheDocument()
    await user.keyboard('{End}')
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveFocus()
    expect(screen.getByText('settings of Booth Co')).toBeInTheDocument()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: 'Events' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Events' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'Team' })).toHaveAttribute('tabindex', '-1')
  })

  it('shows the Links tab to owners and admins only', () => {
    for (const [role, expected] of [['owner', true], ['admin', true], ['operator', false], ['viewer', false]] as const) {
      const workspace = biz('w1', 'Booth Co', role)
      setup({ businesses: [workspace], current: workspace })
      expect(screen.queryByRole('tab', { name: 'Links' }) !== null, role).toBe(expected)
      cleanup()
    }
  })

  it('keeps the other sections for everyone, in the same order', () => {
    const workspace = biz('w1', 'Booth Co', 'operator')
    setup({ businesses: [workspace], current: workspace })
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Events', 'Team', 'Settings'])
  })

  it('shows the Links section with the current workspace', async () => {
    open()
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Links' }))
    expect(screen.getByText('links of Booth Co')).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Events', 'Links', 'Team', 'Settings'])
  })

  it('links each tab to its panel for assistive technology', () => {
    open()
    const tab = screen.getByRole('tab', { name: 'Events' })
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tab.id)
  })

  it('offers a workspace switcher only when there are several', async () => {
    const other = biz('w2', 'Second Studio')
    const { value } = open({ businesses: [current, other] })
    await userEvent.setup().selectOptions(screen.getByLabelText('Workspace'), 'w2')
    expect(value.setCurrent).toHaveBeenCalledWith('w2')
  })

  it('has no switcher with a single workspace', () => {
    open()
    expect(screen.queryByLabelText('Workspace')).not.toBeInTheDocument()
  })
})
