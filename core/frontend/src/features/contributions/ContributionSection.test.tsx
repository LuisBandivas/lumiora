// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QRCode from 'qrcode'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContributionSection } from './ContributionSection'
import * as api from './contributionsApi'
import * as gallery from '../gallery/galleryApi'
import type { BusinessEvent } from '../events/eventsApi'
import type { GalleryCreation } from '../gallery/galleryApi'

vi.mock('./contributionsApi', () => ({
  getContributionSettings: vi.fn(), saveContributionSettings: vi.fn(), rotateContributionLink: vi.fn(), fetchContributionLimits: vi.fn(),
  listParticipants: vi.fn(), setParticipantBlocked: vi.fn(), listHeldPhotos: vi.fn(), listReportedPhotos: vi.fn(), approvePhoto: vi.fn(), dismissReport: vi.fn(),
}))
vi.mock('../gallery/galleryApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../gallery/galleryApi')>()),
  signedUrls: vi.fn(), cachedUrl: vi.fn(), deleteCreation: vi.fn(),
}))
// The real panel draws a QR code on a canvas, which jsdom does not have.
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn() } }))

const event = (over: Partial<BusinessEvent> = {}): BusinessEvent => ({
  id: 'e1', workspace_id: 'ws', name: 'Smith Wedding', event_date: '2026-12-12', client_name: null, status: 'active', created_at: '2026-12-01T00:00:00Z', ...over,
})
const settings = (over: Partial<api.ContributionSettings> = {}): api.ContributionSettings => ({
  event_id: 'e1', token: 'tok-1', enabled: true, event_cap: 150, expires_at: '2099-12-21T00:00:00+00:00',
  participants_can_delete: false, approve_first: false, visibility: 'team', ...over,
})
const photo = (id: string): GalleryCreation => ({
  id, owner_id: 'guest', title: `Photo ${id}`, template_id: 't', folder_id: 'f1', png_path: `${id}.png`, thumbnail_path: `${id}-t.png`, png_bytes: 1, created_at: '2026-12-02T00:00:00Z', contributed: true,
})
const guest = (over: Partial<api.Participant> = {}): api.Participant => ({ user_id: 'u1', email: 'ann@example.test', blocked: false, photo_count: 2, joined_at: '2026-12-02T00:00:00Z', ...over })

const onPhotosChanged = vi.fn()
const onParticipants = vi.fn()
const renderSection = (over: Partial<BusinessEvent> = {}) =>
  render(<ContributionSection event={event(over)} folderId="f1" refreshKey={0} onPhotosChanged={onPhotosChanged} onParticipants={onParticipants} />)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.getContributionSettings).mockResolvedValue(null)
  vi.mocked(api.fetchContributionLimits).mockResolvedValue(null)
  vi.mocked(api.listParticipants).mockResolvedValue([])
  vi.mocked(api.listHeldPhotos).mockResolvedValue([])
  vi.mocked(api.listReportedPhotos).mockResolvedValue([])
  vi.mocked(api.saveContributionSettings).mockResolvedValue('tok-1')
  vi.mocked(gallery.signedUrls).mockResolvedValue(new Map())
  vi.mocked(gallery.cachedUrl).mockReturnValue(undefined)
  vi.mocked(QRCode.toDataURL).mockResolvedValue('data:image/png;base64,AAAA' as never)
})

describe('first set-up', () => {
  it('starts switched off with blank fields, and saving sends "use the defaults"', async () => {
    const user = userEvent.setup()
    renderSection()
    const enabled = await screen.findByRole('group', { name: 'Guest photos' })
    expect(within(enabled).getByRole('radio', { name: 'Off' })).toBeChecked()
    expect(screen.getByLabelText(/Photo limit for the event/)).toHaveValue(null)
    expect(screen.getByLabelText(/Last day to add photos/)).toHaveValue('')
    expect(screen.queryByRole('region', { name: 'Guest link' })).not.toBeInTheDocument()
    await user.click(within(enabled).getByRole('radio', { name: 'On' }))
    await user.click(screen.getByRole('button', { name: 'Save guest photo settings' }))
    expect(api.saveContributionSettings).toHaveBeenCalledWith('e1', { enabled: true, eventCap: null, expiresAt: null, participantsCanDelete: false, approveFirst: false, visibility: 'team' })
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
  })

  it('sends the chosen limit, last day and options', async () => {
    const user = userEvent.setup()
    renderSection()
    await screen.findByRole('button', { name: 'Save guest photo settings' })
    await user.type(screen.getByLabelText(/Photo limit for the event/), '120')
    await user.type(screen.getByLabelText(/Last day to add photos/), '2026-12-20')
    await user.click(within(screen.getByRole('group', { name: 'Guests can delete their own photos' })).getByRole('radio', { name: 'On' }))
    await user.click(within(screen.getByRole('group', { name: 'Check photos before they appear' })).getByRole('radio', { name: 'On' }))
    await user.click(within(screen.getByRole('group', { name: 'Who sees the gallery' })).getByRole('radio', { name: 'Guests see their own' }))
    await user.click(screen.getByRole('button', { name: 'Save guest photo settings' }))
    expect(api.saveContributionSettings).toHaveBeenCalledWith('e1', { enabled: false, eventCap: 120, expiresAt: '2026-12-21T00:00:00.000Z', participantsCanDelete: true, approveFirst: true, visibility: 'own' })
  })

  it('refuses a limit that is not a whole number from 1 to 500 and saves nothing', async () => {
    const user = userEvent.setup()
    renderSection()
    await screen.findByRole('button', { name: 'Save guest photo settings' })
    await user.type(screen.getByLabelText(/Photo limit for the event/), '501')
    await user.click(screen.getByRole('button', { name: 'Save guest photo settings' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/whole number from 1 to 500/)
    expect(api.saveContributionSettings).not.toHaveBeenCalled()
  })

  it('shows the reason when saving fails and keeps what was typed', async () => {
    const user = userEvent.setup()
    vi.mocked(api.saveContributionSettings).mockRejectedValue(new Error('You do not have permission to do that.'))
    renderSection()
    await screen.findByRole('button', { name: 'Save guest photo settings' })
    await user.type(screen.getByLabelText(/Photo limit for the event/), '40')
    await user.click(screen.getByRole('button', { name: 'Save guest photo settings' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have permission to do that.')
    expect(screen.getByLabelText(/Photo limit for the event/)).toHaveValue(40)
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument()
  })
})

describe('existing settings', () => {
  beforeEach(() => vi.mocked(api.getContributionSettings).mockResolvedValue(settings({ participants_can_delete: true, visibility: 'link' })))

  it('shows what is stored, including the last day the database computed', async () => {
    renderSection()
    expect(await screen.findByLabelText(/Photo limit for the event/)).toHaveValue(150)
    expect(screen.getByLabelText(/Last day to add photos/)).toHaveValue('2099-12-20')
    expect(within(screen.getByRole('group', { name: 'Guests can delete their own photos' })).getByRole('radio', { name: 'On' })).toBeChecked()
    expect(within(screen.getByRole('group', { name: 'Who sees the gallery' })).getByRole('radio', { name: 'Anyone with the client link' })).toBeChecked()
  })

  it('warns that the client link shows every photo when that choice is on', async () => {
    renderSection()
    expect(await screen.findByText(/Anyone with the client link can see all photos in this event/)).toBeInTheDocument()
  })

  it('states the limits the upload function reports, not numbers of its own', async () => {
    vi.mocked(api.fetchContributionLimits).mockResolvedValue({ max_photos_per_account: 7, max_photo_bytes: 26214400 })
    renderSection()
    expect(await screen.findByText(/up to 7 photos to this event, up to 25 MB each/)).toBeInTheDocument()
    expect(api.fetchContributionLimits).toHaveBeenCalledWith('tok-1')
  })

  it('leaves the limits sentence out when they cannot be read', async () => {
    renderSection()
    await screen.findByLabelText(/Photo limit for the event/)
    expect(screen.queryByText(/Each guest can add up to/)).not.toBeInTheDocument()
  })

  it('says so when the event is archived or the link has expired or is switched off', async () => {
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings({ expires_at: '2020-01-02T00:00:00+00:00' }))
    const { unmount } = renderSection({ status: 'archived' })
    expect(await screen.findByText(/This event is archived, so guests cannot add photos/)).toBeInTheDocument()
    expect(screen.getByText(/The guest link has expired/)).toBeInTheDocument()
    unmount()
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings({ enabled: false }))
    renderSection()
    expect((await screen.findAllByText(/Guest photos are switched off/)).length).toBeGreaterThan(0)
  })
})

describe('guest link', () => {
  it('shows the link and QR code, separate from the client link', async () => {
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings())
    renderSection()
    const region = await screen.findByRole('region', { name: 'Guest link' })
    expect(within(region).getByLabelText('Guest link address')).toHaveValue(`${window.location.origin}/contribute/tok-1`)
    expect(await within(region).findByAltText('QR code for the guest link')).toBeInTheDocument()
  })

  it('makes a new link only after the host confirms, and says what stops working', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings())
    vi.mocked(api.rotateContributionLink).mockResolvedValue('tok-2')
    renderSection()
    await user.click(await screen.findByRole('button', { name: 'Make a new link…' }))
    expect(screen.getByText(/stop working at once/)).toBeInTheDocument()
    expect(api.rotateContributionLink).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Make a new link' }))
    expect(api.rotateContributionLink).toHaveBeenCalledWith('e1')
  })

  it('cancelling the confirmation changes nothing', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings())
    renderSection()
    await user.click(await screen.findByRole('button', { name: 'Make a new link…' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.rotateContributionLink).not.toHaveBeenCalled()
  })
})

describe('guests', () => {
  beforeEach(() => vi.mocked(api.getContributionSettings).mockResolvedValue(settings()))

  it('lists who added photos with their counts and passes the list on for the photo viewer', async () => {
    vi.mocked(api.listParticipants).mockResolvedValue([guest(), guest({ user_id: 'u2', email: 'ben@example.test', photo_count: 1, blocked: true })])
    renderSection()
    expect(await screen.findByText('ann@example.test')).toBeInTheDocument()
    expect(screen.getByText('2 photos')).toBeInTheDocument()
    expect(screen.getByText('1 photo · Blocked')).toBeInTheDocument()
    await waitFor(() => expect(onParticipants).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ email: 'ann@example.test' })])))
  })

  it('says when nobody has added a photo yet', async () => {
    renderSection()
    expect(await screen.findByText('No guest has added a photo yet.')).toBeInTheDocument()
  })

  it('blocks only after confirmation and explains that photos stay', async () => {
    const user = userEvent.setup()
    vi.mocked(api.listParticipants).mockResolvedValue([guest()])
    vi.mocked(api.setParticipantBlocked).mockResolvedValue()
    renderSection()
    await user.click(await screen.findByRole('button', { name: 'Block ann@example.test' }))
    expect(screen.getByText(/Photos they already added stay until you delete them/)).toBeInTheDocument()
    expect(api.setParticipantBlocked).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Block' }))
    expect(api.setParticipantBlocked).toHaveBeenCalledWith('e1', 'u1', true)
  })

  it('unblocks straight away', async () => {
    const user = userEvent.setup()
    vi.mocked(api.listParticipants).mockResolvedValue([guest({ blocked: true })])
    vi.mocked(api.setParticipantBlocked).mockResolvedValue()
    renderSection()
    await user.click(await screen.findByRole('button', { name: 'Unblock ann@example.test' }))
    expect(api.setParticipantBlocked).toHaveBeenCalledWith('e1', 'u1', false)
  })
})

describe('review list', () => {
  it('stays out of the way when nothing is waiting and photos are not held', async () => {
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings())
    renderSection()
    await screen.findByText('No guest has added a photo yet.')
    await waitFor(() => expect(api.listHeldPhotos).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: 'Waiting for review' })).not.toBeInTheDocument()
  })

  it('explains the empty list when the host reviews first', async () => {
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings({ approve_first: true }))
    renderSection()
    expect(await screen.findByText(/Nothing is waiting/)).toBeInTheDocument()
  })

  it('approves a held photo and tells the event page to reload', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings({ approve_first: true }))
    vi.mocked(api.listHeldPhotos).mockResolvedValueOnce([photo('p1')]).mockResolvedValue([])
    vi.mocked(api.approvePhoto).mockResolvedValue()
    renderSection()
    await user.click(await screen.findByRole('button', { name: 'Approve Photo p1' }))
    expect(api.approvePhoto).toHaveBeenCalledWith('p1')
    await waitFor(() => expect(onPhotosChanged).toHaveBeenCalled())
    expect(await screen.findByText(/Nothing is waiting/)).toBeInTheDocument()
  })

  it('deletes a held photo only after confirmation', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings({ approve_first: true }))
    vi.mocked(api.listHeldPhotos).mockResolvedValue([photo('p1')])
    vi.mocked(gallery.deleteCreation).mockResolvedValue()
    renderSection()
    await user.click(await screen.findByRole('button', { name: 'Delete Photo p1' }))
    expect(gallery.deleteCreation).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete photo' }))
    expect(gallery.deleteCreation).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))
  })

  it('shows a reported photo with its reason; dismissing keeps the photo', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings())
    vi.mocked(api.listReportedPhotos).mockResolvedValue([{ report: { id: 'r1', creation_id: 'p2', reason: 'Not for this event', created_at: '2026-12-03T00:00:00Z' }, photo: photo('p2') }])
    vi.mocked(api.dismissReport).mockResolvedValue()
    renderSection()
    expect(await screen.findByText('Reported: Not for this event')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dismiss report on Photo p2' }))
    expect(api.dismissReport).toHaveBeenCalledWith('r1')
    expect(gallery.deleteCreation).not.toHaveBeenCalled()
  })

  it('says "no reason given" for a report without one', async () => {
    vi.mocked(api.getContributionSettings).mockResolvedValue(settings())
    vi.mocked(api.listReportedPhotos).mockResolvedValue([{ report: { id: 'r1', creation_id: 'p2', reason: null, created_at: '2026-12-03T00:00:00Z' }, photo: photo('p2') }])
    renderSection()
    expect(await screen.findByText('Reported: no reason given')).toBeInTheDocument()
  })
})

describe('loading problems', () => {
  it('shows the problem instead of an empty form when the settings cannot be read', async () => {
    vi.mocked(api.getContributionSettings).mockRejectedValue(new Error('Something went wrong. Please try again.'))
    renderSection()
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.')
    expect(screen.queryByRole('button', { name: 'Save guest photo settings' })).not.toBeInTheDocument()
  })
})
