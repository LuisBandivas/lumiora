// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EventsPanel } from './EventsPanel'
import type { BusinessEvent } from './eventsApi'
import * as api from './eventsApi'
import * as gallery from '../gallery/galleryApi'
import * as contributions from '../contributions/contributionsApi'
import { verifiedHost } from '../domains/domainsApi'
import type { GalleryCreation } from '../gallery/galleryApi'
import type { Workspace } from '../../platform/workspaces/workspacesApi'

vi.mock('./eventsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./eventsApi')>()),
  listEvents: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  setEventStatus: vi.fn(),
  deleteEvent: vi.fn(),
  eventFolderId: vi.fn(),
  eventShareToken: vi.fn(),
  listEventPhotos: vi.fn(),
}))
vi.mock('../gallery/galleryApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../gallery/galleryApi')>()),
  signedUrls: vi.fn(),
  cachedUrl: vi.fn(),
  deleteCreation: vi.fn(),
  downloadCreation: vi.fn(),
  shareTarget: vi.fn(),
  stopSharing: vi.fn(),
}))
vi.mock('../domains/domainsApi', () => ({ verifiedHost: vi.fn() }))
// Guest photo settings have their own tests; here an event simply has none set up.
vi.mock('../contributions/contributionsApi', () => ({
  getContributionSettings: vi.fn(), fetchContributionLimits: vi.fn(), listParticipants: vi.fn(), listHeldPhotos: vi.fn(), listReportedPhotos: vi.fn(),
  saveContributionSettings: vi.fn(), rotateContributionLink: vi.fn(), setParticipantBlocked: vi.fn(), approvePhoto: vi.fn(), dismissReport: vi.fn(),
}))
// The real panel draws a QR code on a canvas, which jsdom does not have.
vi.mock('../gallery/SharePanel', () => ({ SharePanel: ({ token, display, customHost }: { token: string; display?: string; customHost?: string | null }) => <div role="region" aria-label={`Share ${display}`}>link {token}{customHost ? ` on ${customHost}` : ''}</div> }))

const event = (over: Partial<BusinessEvent>): BusinessEvent => ({
  id: 'e1', workspace_id: 'ws', name: 'Smith Wedding', event_date: '2026-12-12', client_name: 'Smith family', status: 'active', created_at: '2026-12-01T00:00:00Z', ...over,
})
const photo = (id: string, owner: string): GalleryCreation => ({
  id, owner_id: owner, title: `Photo ${id}`, template_id: 't', folder_id: 'folder-1', png_path: `${id}.png`, thumbnail_path: `${id}-t.png`, png_bytes: 10, created_at: '2026-12-02T00:00:00Z',
})
const workspace = (role: Workspace['role']): Workspace => ({ id: 'ws', kind: 'business', name: 'Booth Co', role })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.listEvents).mockResolvedValue([event({}), event({ id: 'e2', name: 'Old Gala', event_date: null, client_name: null, status: 'archived' })])
  vi.mocked(api.eventFolderId).mockResolvedValue('folder-1')
  vi.mocked(api.eventShareToken).mockResolvedValue(null)
  vi.mocked(api.listEventPhotos).mockResolvedValue({ items: [photo('mine', 'me'), photo('theirs', 'other')], next: null })
  vi.mocked(gallery.signedUrls).mockResolvedValue(new Map())
  vi.mocked(gallery.cachedUrl).mockReturnValue(undefined)
  vi.mocked(verifiedHost).mockResolvedValue(null)
  vi.mocked(contributions.getContributionSettings).mockResolvedValue(null)
  vi.mocked(contributions.fetchContributionLimits).mockResolvedValue(null)
  vi.mocked(contributions.listParticipants).mockResolvedValue([])
  vi.mocked(contributions.listHeldPhotos).mockResolvedValue([])
  vi.mocked(contributions.listReportedPhotos).mockResolvedValue([])
})

const renderPanel = (role: Workspace['role']) => render(<EventsPanel workspace={workspace(role)} userId="me" />)

describe('events list', () => {
  it('lists events with their date, client and status', async () => {
    renderPanel('viewer')
    expect(await screen.findByText('Smith Wedding')).toBeInTheDocument()
    expect(screen.getByText(/Smith family/)).toBeInTheDocument()
    expect(screen.getByText('Old Gala')).toBeInTheDocument()
    expect(screen.getByText('Archived')).toBeInTheDocument()
  })

  it('hides event creation from people who cannot manage events', async () => {
    renderPanel('operator')
    await screen.findByText('Smith Wedding')
    expect(screen.queryByRole('button', { name: 'New event' })).not.toBeInTheDocument()
  })

  it('explains the empty state differently for managers and others', async () => {
    vi.mocked(api.listEvents).mockResolvedValue([])
    const { unmount } = renderPanel('admin')
    expect(await screen.findByRole('button', { name: 'Create the first event' })).toBeInTheDocument()
    unmount()
    renderPanel('viewer')
    expect(await screen.findByText(/Owners and admins create events/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create the first event' })).not.toBeInTheDocument()
  })

  it('shows a load failure with a way to retry', async () => {
    vi.mocked(api.listEvents).mockRejectedValueOnce(new Error('Could not load events.'))
    const user = userEvent.setup()
    renderPanel('admin')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load events.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Smith Wedding')).toBeInTheDocument()
  })

  it('creates an event from the form with a trimmed name and no date or client', async () => {
    vi.mocked(api.createEvent).mockResolvedValue('e9')
    const user = userEvent.setup()
    renderPanel('admin')
    await user.click(await screen.findByRole('button', { name: 'New event' }))
    const dialog = screen.getByRole('dialog', { name: 'New event' })
    await user.type(within(dialog).getByLabelText('Event name'), '  Gala  ')
    await user.click(within(dialog).getByRole('button', { name: 'Create event' }))
    expect(api.createEvent).toHaveBeenCalledWith('ws', { name: 'Gala', date: null, clientName: null })
  })

  it('will not submit a blank name', async () => {
    const user = userEvent.setup()
    renderPanel('admin')
    await user.click(await screen.findByRole('button', { name: 'New event' }))
    expect(within(screen.getByRole('dialog', { name: 'New event' })).getByRole('button', { name: 'Create event' })).toBeDisabled()
  })
})

describe('event page', () => {
  const open = async (role: Workspace['role']) => {
    const user = userEvent.setup()
    renderPanel(role)
    await user.click(await screen.findByRole('button', { name: /Smith Wedding/ }))
    await screen.findByRole('button', { name: 'All events' })
    return user
  }

  it('gives owners and admins the management controls and the client link', async () => {
    await open('admin')
    for (const name of ['Edit', 'Archive', 'Delete event…']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Create client link' })).toBeInTheDocument()
  })

  it('gives operators and viewers the photos only', async () => {
    await open('operator')
    expect(await screen.findByRole('button', { name: 'Open Photo mine' })).toBeInTheDocument()
    for (const name of ['Edit', 'Archive', 'Delete event…', 'Create client link']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
  })

  it('shows guest photo settings to owners and admins only', async () => {
    const { unmount } = renderPanel('admin')
    await userEvent.setup().click(await screen.findByRole('button', { name: /Smith Wedding/ }))
    expect(await screen.findByRole('heading', { name: 'Guest photos' })).toBeInTheDocument()
    expect(contributions.getContributionSettings).toHaveBeenCalledWith('e1')
    unmount()
    vi.mocked(contributions.getContributionSettings).mockClear()
    await open('operator')
    await screen.findByRole('button', { name: 'Open Photo mine' })
    expect(screen.queryByRole('heading', { name: 'Guest photos' })).not.toBeInTheDocument()
    expect(contributions.getContributionSettings).not.toHaveBeenCalled()
  })

  it('tells owners and admins which guest added a photo, and that it is waiting', async () => {
    vi.mocked(contributions.getContributionSettings).mockResolvedValue({ event_id: 'e1', token: 't', enabled: true, event_cap: 10, expires_at: '2099-01-01T00:00:00Z', participants_can_delete: false, approve_first: true, visibility: 'team' })
    vi.mocked(contributions.listParticipants).mockResolvedValue([{ user_id: 'guest-1', email: 'ann@example.test', blocked: false, photo_count: 1, joined_at: '2026-12-02T00:00:00Z' }])
    vi.mocked(api.listEventPhotos).mockResolvedValue({ items: [{ ...photo('g1', 'guest-1'), contributed: true, review_status: 'pending' }, photo('mine', 'me')], next: null })
    vi.mocked(gallery.signedUrls).mockResolvedValue(new Map())
    const user = await open('admin')
    await user.click(await screen.findByRole('button', { name: 'Open Photo g1' }))
    expect(await within(screen.getByRole('dialog')).findByText(/Added by a guest: ann@example.test · Waiting for your approval/)).toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Open Photo mine' }))
    expect(within(screen.getByRole('dialog')).queryByText(/Added by a guest/)).not.toBeInTheDocument()
  })

  it('lets an operator delete only their own photo', async () => {
    const user = await open('operator')
    await user.click(await screen.findByRole('button', { name: 'Open Photo theirs' }))
    expect(screen.queryByRole('button', { name: 'Delete photo' })).not.toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog', { name: 'Photo theirs details' })).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Open Photo mine' }))
    expect(screen.getByRole('button', { name: 'Delete photo' })).toBeInTheDocument()
  })

  it('lets people step through an event\'s photos with the buttons and the keyboard', async () => {
    const user = await open('operator')
    await user.click(await screen.findByRole('button', { name: 'Open Photo mine' }))
    const dialog = () => screen.getByRole('dialog')
    expect(within(dialog()).getByText('1 of 2')).toBeInTheDocument()
    expect(within(dialog()).getByRole('button', { name: 'Previous image' })).toBeDisabled()
    await user.click(within(dialog()).getByRole('button', { name: 'Next image' }))
    expect(within(dialog()).getByRole('heading', { name: 'Photo theirs' })).toBeInTheDocument()
    expect(within(dialog()).getByText('2 of 2')).toBeInTheDocument()
    expect(within(dialog()).getByRole('button', { name: 'Next image' })).toBeDisabled()
    await user.keyboard('{ArrowLeft}')
    expect(within(dialog()).getByRole('heading', { name: 'Photo mine' })).toBeInTheDocument()
  })

  it('lets an admin delete any photo, after a confirmation', async () => {
    vi.mocked(gallery.deleteCreation).mockResolvedValue(undefined)
    const user = await open('admin')
    await user.click(await screen.findByRole('button', { name: 'Open Photo theirs' }))
    await user.click(screen.getByRole('button', { name: 'Delete photo' }))
    expect(gallery.deleteCreation).not.toHaveBeenCalled()
    await user.click(within(screen.getByRole('dialog', { name: 'Delete this photo?' })).getByRole('button', { name: 'Delete photo' }))
    expect(gallery.deleteCreation).toHaveBeenCalledWith(expect.objectContaining({ id: 'theirs' }))
  })

  it('never offers a viewer a delete button', async () => {
    const user = await open('viewer')
    await user.click(await screen.findByRole('button', { name: 'Open Photo mine' }))
    expect(screen.queryByRole('button', { name: 'Delete photo' })).not.toBeInTheDocument()
  })

  it('creates the client link through the share control', async () => {
    vi.mocked(gallery.shareTarget).mockResolvedValue({ token: 'tok-1', creation_id: null, folder_id: 'folder-1' })
    const user = await open('owner')
    await user.click(await screen.findByRole('button', { name: 'Create client link' }))
    expect(gallery.shareTarget).toHaveBeenCalledWith(null, 'folder-1')
    expect(await screen.findByRole('region', { name: 'Share this event gallery' })).toHaveTextContent('tok-1')
  })

  it('builds the client link on the verified custom domain when the workspace has one', async () => {
    vi.mocked(verifiedHost).mockResolvedValue('photos.studio.com')
    vi.mocked(api.eventShareToken).mockResolvedValue('tok-9')
    await open('owner')
    expect(await screen.findByRole('region', { name: 'Share this event gallery' })).toHaveTextContent('link tok-9 on photos.studio.com')
  })

  it('does not look up a domain for an operator, who cannot create links', async () => {
    await open('operator')
    expect(verifiedHost).not.toHaveBeenCalled()
  })

  it('says an archived event takes no new photos and offers Reopen', async () => {
    vi.mocked(api.listEvents).mockResolvedValue([event({ status: 'archived' })])
    await open('admin')
    expect(screen.getByText(/archived: new photos cannot be saved/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reopen' })).toBeInTheDocument()
  })

  it('shows why an event with photos cannot be deleted', async () => {
    vi.mocked(api.deleteEvent).mockRejectedValue(new Error('Delete the photos in this event first'))
    const user = await open('admin')
    await user.click(screen.getByRole('button', { name: 'Delete event…' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Delete Smith Wedding?' })).getByRole('button', { name: 'Delete event' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Delete the photos in this event first')
  })

  it('moves keyboard focus to the event heading when it opens, and back to its row on return', async () => {
    const user = await open('admin')
    expect(screen.getByRole('heading', { name: 'Smith Wedding' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'All events' }))
    expect(await screen.findByRole('button', { name: /Smith Wedding/ })).toHaveFocus()
  })

  it('can be opened and left using only the keyboard', async () => {
    const user = userEvent.setup()
    renderPanel('operator')
    const row = await screen.findByRole('button', { name: /Smith Wedding/ })
    row.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('button', { name: 'All events' })).toBeInTheDocument()
    // Focus starts on the heading (after the Back button), so Shift+Tab reaches Back and Tab moves on to the photos.
    await user.tab()
    expect(screen.getByRole('button', { name: 'Open Photo mine' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'All events' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('button', { name: /Smith Wedding/ })).toHaveFocus()
  })

  it('shows an empty gallery with guidance suited to the role', async () => {
    vi.mocked(api.listEventPhotos).mockResolvedValue({ items: [], next: null })
    await open('operator')
    expect(await screen.findByText(/Make a photo and choose this event/)).toBeInTheDocument()
  })
})
