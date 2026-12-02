// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LinksPanel } from './LinksPanel'
import { listWorkspaceLinks, type WorkspaceLink } from './eventsApi'
import { stopSharing } from '../gallery/galleryApi'
import { verifiedHost } from '../domains/domainsApi'
import type { Workspace } from '../../platform/workspaces/workspacesApi'

vi.mock('./eventsApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('./eventsApi')>()), listWorkspaceLinks: vi.fn() }))
vi.mock('../gallery/galleryApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('../gallery/galleryApi')>()), stopSharing: vi.fn() }))
vi.mock('../domains/domainsApi', () => ({ verifiedHost: vi.fn() }))

const workspace: Workspace = { id: 'ws', kind: 'business', name: 'Booth Co', role: 'admin' }
const links: WorkspaceLink[] = [
  { token: 't-new', createdAt: '2026-12-10T00:00:00Z', kind: 'event', name: 'Corporate Party', archived: false },
  { token: 't-old', createdAt: '2026-11-01T00:00:00Z', kind: 'event', name: 'Spring Launch', archived: true },
  { token: 't-photo', createdAt: '2026-12-02T00:00:00Z', kind: 'photo', name: 'Cake table', archived: false },
]

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(listWorkspaceLinks).mockResolvedValue(links)
  vi.mocked(stopSharing).mockResolvedValue(undefined)
  vi.mocked(verifiedHost).mockResolvedValue(null)
})

describe('LinksPanel', () => {
  it('lists every active link with what it opens, its kind and when it was made', async () => {
    render(<LinksPanel workspace={workspace} />)
    expect(await screen.findByText('Corporate Party')).toBeInTheDocument()
    expect(screen.getByText('Spring Launch')).toBeInTheDocument()
    expect(screen.getByText('Cake table')).toBeInTheDocument()
    expect(screen.getByText(/Single photo/)).toBeInTheDocument()
    expect(screen.getAllByText(/Event gallery/)).toHaveLength(2)
  })

  it('flags a link whose event is archived, so it is not forgotten', async () => {
    render(<LinksPanel workspace={workspace} />)
    await screen.findByText('Spring Launch')
    expect(screen.getByText(/event archived/)).toBeInTheDocument()
    expect(screen.getAllByText(/event archived/)).toHaveLength(1)
  })

  it('explains what a link exposes and that it outlives archiving', async () => {
    render(<LinksPanel workspace={workspace} />)
    expect(await screen.findByText(/nothing else in the workspace/)).toBeInTheDocument()
    expect(screen.getByText(/even after an event is archived/)).toBeInTheDocument()
  })

  it('copies the public address of a link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<LinksPanel workspace={workspace} />)
    await user.click(await screen.findByRole('button', { name: 'Copy link for Corporate Party' }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/share/t-new`)
    expect(await screen.findByRole('button', { name: 'Copy link for Corporate Party' })).toHaveTextContent('Copied')
  })

  it('copies the address on the workspace\'s verified custom domain when it has one', async () => {
    vi.mocked(verifiedHost).mockResolvedValue('photos.studio.com')
    const writeText = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<LinksPanel workspace={workspace} />)
    await screen.findByText('Corporate Party')
    await vi.waitFor(() => expect(verifiedHost).toHaveBeenCalledWith('ws'))
    await user.click(screen.getByRole('button', { name: 'Copy link for Corporate Party' }))
    expect(writeText).toHaveBeenCalledWith('https://photos.studio.com/share/t-new')
  })

  it('asks before stopping a link, and does nothing on Cancel', async () => {
    const user = userEvent.setup()
    render(<LinksPanel workspace={workspace} />)
    await user.click(await screen.findByRole('button', { name: 'Stop sharing Corporate Party' }))
    const dialog = screen.getByRole('dialog', { name: 'Stop sharing Corporate Party?' })
    expect(dialog).toHaveTextContent('stops working straight away')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(stopSharing).not.toHaveBeenCalled()
  })

  it('stops the link after confirmation and reloads the list', async () => {
    const user = userEvent.setup()
    render(<LinksPanel workspace={workspace} />)
    await user.click(await screen.findByRole('button', { name: 'Stop sharing Spring Launch' }))
    vi.mocked(listWorkspaceLinks).mockResolvedValue(links.filter((link) => link.token !== 't-old'))
    await user.click(within(screen.getByRole('dialog', { name: 'Stop sharing Spring Launch?' })).getByRole('button', { name: 'Stop sharing' }))
    expect(stopSharing).toHaveBeenCalledWith('t-old')
    expect(await screen.findByRole('status')).toHaveTextContent('“Spring Launch” is no longer shared.')
    await vi.waitFor(() => expect(screen.queryByText('Spring Launch')).not.toBeInTheDocument())
  })

  it('shows a helpful empty state', async () => {
    vi.mocked(listWorkspaceLinks).mockResolvedValue([])
    render(<LinksPanel workspace={workspace} />)
    expect(await screen.findByText('No client links yet')).toBeInTheDocument()
    expect(screen.getByText(/Create client link/)).toBeInTheDocument()
  })

  it('shows a load failure with a retry', async () => {
    vi.mocked(listWorkspaceLinks).mockRejectedValueOnce(new Error('Could not load the links.'))
    const user = userEvent.setup()
    render(<LinksPanel workspace={workspace} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the links.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Corporate Party')).toBeInTheDocument()
  })

  it('reports a failed stop without losing the link', async () => {
    vi.mocked(stopSharing).mockRejectedValue(new Error('You do not have permission to do that.'))
    const user = userEvent.setup()
    render(<LinksPanel workspace={workspace} />)
    await user.click(await screen.findByRole('button', { name: 'Stop sharing Corporate Party' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Stop sharing' }))
    expect(await screen.findByRole('status')).toHaveTextContent('You do not have permission to do that.')
    expect(screen.getByText('Corporate Party')).toBeInTheDocument()
  })
})
