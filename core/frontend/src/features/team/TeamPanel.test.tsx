// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TeamPanel } from './TeamPanel'
import type { Member, Workspace } from '../../platform/workspaces/workspacesApi'
import * as api from '../../platform/workspaces/workspacesApi'

vi.mock('../../platform/workspaces/workspacesApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../platform/workspaces/workspacesApi')>()),
  listMembers: vi.fn(),
  listInvitations: vi.fn(),
  inviteMember: vi.fn(),
  changeMemberRole: vi.fn(),
  removeMember: vi.fn(),
  revokeInvitation: vi.fn(),
}))

const member = (user_id: string, email: string, role: Member['role']): Member => ({ user_id, email, role, joined_at: '2026-12-01T00:00:00Z' })
const workspace = (role: Workspace['role']): Workspace => ({ id: 'ws', kind: 'business', name: 'Booth Co', role })
const team = [member('me', 'me@x.test', 'admin'), member('own', 'owner@x.test', 'owner'), member('op', 'op@x.test', 'operator'), member('ad', 'admin2@x.test', 'admin')]

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.listMembers).mockResolvedValue(team)
  vi.mocked(api.listInvitations).mockResolvedValue([])
})

const renderPanel = (role: Workspace['role'], userId = 'me') => render(<TeamPanel workspace={workspace(role)} userId={userId} onChanged={async () => {}} />)

describe('TeamPanel by role', () => {
  it('shows an operator only their role and a way to leave', async () => {
    renderPanel('operator')
    expect(await screen.findByRole('heading', { name: 'Your role: Operator' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leave this workspace' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument()
    expect(api.listMembers).not.toHaveBeenCalled()
  })

  it('lets an admin invite only operators and viewers', async () => {
    renderPanel('admin')
    const roles = await screen.findByLabelText('Role')
    expect(within(roles).getAllByRole('option').map((option) => option.textContent)).toEqual(['Operator', 'Viewer'])
  })

  it('lets an owner invite admins as well', async () => {
    renderPanel('owner', 'own')
    const roles = await screen.findByLabelText('Role')
    expect(within(roles).getAllByRole('option').map((option) => option.textContent)).toEqual(['Admin', 'Operator', 'Viewer'])
  })

  it('gives an admin controls for operators but not for the owner or another admin', async () => {
    renderPanel('admin')
    expect(await screen.findByLabelText('Role for op@x.test')).toBeInTheDocument()
    expect(screen.queryByLabelText('Role for owner@x.test')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Role for admin2@x.test')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(1)
  })

  it('does not offer the owner a Leave button and explains why', async () => {
    vi.mocked(api.listMembers).mockResolvedValue([member('own', 'owner@x.test', 'owner'), member('op', 'op@x.test', 'operator')])
    renderPanel('owner', 'own')
    await screen.findByText('owner@x.test')
    expect(screen.queryByRole('button', { name: 'Leave' })).not.toBeInTheDocument()
    expect(screen.getByText(/transfer ownership in Settings first/i)).toBeInTheDocument()
  })
})

describe('TeamPanel actions', () => {
  it('creates an invite link, shows it, and says nothing is emailed', async () => {
    vi.mocked(api.inviteMember).mockResolvedValue('11111111-2222-4333-8444-555555555555')
    const user = userEvent.setup()
    renderPanel('admin')
    await user.type(await screen.findByLabelText('Email address'), 'new@x.test')
    await user.click(screen.getByRole('button', { name: 'Create invite link' }))
    expect(api.inviteMember).toHaveBeenCalledWith('ws', 'new@x.test', 'operator')
    const link = await screen.findByLabelText('Invite link for new@x.test')
    expect(link).toHaveValue(`${window.location.origin}/invite/11111111-2222-4333-8444-555555555555`)
    expect(screen.getByText(/does not send email/i)).toBeInTheDocument()
  })

  it('asks before removing someone, and does nothing on Cancel', async () => {
    const user = userEvent.setup()
    renderPanel('admin')
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    const dialog = screen.getByRole('dialog', { name: 'Remove op@x.test?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(api.removeMember).not.toHaveBeenCalled()
  })

  it('removes the member after confirmation', async () => {
    vi.mocked(api.removeMember).mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderPanel('admin')
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    const dialog = screen.getByRole('dialog', { name: 'Remove op@x.test?' })
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
    expect(api.removeMember).toHaveBeenCalledWith('ws', 'op')
  })

  it('shows a failed action as an alert instead of failing silently', async () => {
    vi.mocked(api.inviteMember).mockRejectedValue(new Error('That person is already a member'))
    const user = userEvent.setup()
    renderPanel('admin')
    await user.type(await screen.findByLabelText('Email address'), 'op@x.test')
    await user.click(screen.getByRole('button', { name: 'Create invite link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That person is already a member')
  })
})
