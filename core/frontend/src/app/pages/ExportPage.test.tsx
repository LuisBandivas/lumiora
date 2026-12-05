// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ExportPage } from './ExportPage'
import { useAuth } from '../../features/auth/authContext'
import { useSaveOptions } from '../../features/events/useSaveOptions'
import type { SaveOption } from '../../features/events/eventsApi'
import { renderComposition } from '../../features/editor/renderComposition'
import { saveCreation } from '../../features/gallery/galleryApi'
import { findTemplate } from '../../features/templates/catalog'
import { downloadBlob } from '../../features/export/downloadBlob'
import * as contribution from '../../features/contributions/participantApi'

vi.mock('../../features/auth/authContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../features/events/useSaveOptions', () => ({ useSaveOptions: vi.fn() }))
vi.mock('../../features/gallery/galleryApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../features/gallery/galleryApi')>()),
  saveCreation: vi.fn(),
}))
// Rendering needs a real canvas; these tests are about the save panel, not the picture.
vi.mock('../../features/editor/CompositionPreview', () => ({ CompositionPreview: () => <div>preview</div> }))
vi.mock('../../features/editor/renderComposition', () => ({
  EXPORT_WIDTH: 1200, exportHeight: () => 1332, renderComposition: vi.fn(),
}))
vi.mock('../../features/export/renderCompositionVideo', () => ({ renderCompositionVideo: vi.fn(), VIDEO_WIDTH: 720 }))
vi.mock('../../features/export/downloadBlob', () => ({ downloadBlob: vi.fn() }))
vi.mock('../../features/contributions/participantApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../features/contributions/participantApi')>()),
  fetchContributionInfo: vi.fn(), uploadContribution: vi.fn(),
}))

const personal: SaveOption = { id: 'personal', label: 'My gallery', destination: { kind: 'personal' } }
const wedding: SaveOption = { id: 'e1', label: 'Smith Wedding · Booth Co', destination: { kind: 'event', workspaceId: 'ws', folderId: 'f1' } }

const setup = (options: SaveOption[], signedIn = true) => {
  vi.mocked(useAuth).mockReturnValue({ user: signedIn ? ({ id: 'me' } as never) : null } as never)
  vi.mocked(useSaveOptions).mockReturnValue(options)
  const template = findTemplate('blank-1')!
  const onLogin = vi.fn()
  render(<ExportPage template={template} photos={{ slots: [], hasMotion: false, clips: [], cameras: [], timer: 0 } as never} edits={{ settings: {} } as never} onBack={vi.fn()} onStartOver={vi.fn()} onLogin={onLogin} />)
  return { onLogin }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(saveCreation).mockResolvedValue('11111111-2222-3333-4444-555555555555')
  vi.mocked(renderComposition).mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
})

describe('Export save panel', () => {
  it('keeps the familiar panel when there is only My gallery', () => {
    setup([personal])
    expect(screen.queryByLabelText('Save to')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save to gallery' })).toBeInTheDocument()
  })

  it('asks a signed-out visitor to sign in instead of saving', async () => {
    const { onLogin } = setup([personal], false)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign in to save' }))
    expect(onLogin).toHaveBeenCalled()
    expect(saveCreation).not.toHaveBeenCalled()
  })

  it('offers a Save to choice that defaults to My gallery', () => {
    setup([personal, wedding])
    expect(screen.getByLabelText('Save to')).toHaveValue('personal')
  })

  it('saves to My gallery by default', async () => {
    const user = userEvent.setup()
    setup([personal, wedding])
    await user.click(screen.getByRole('button', { name: 'Save to gallery' }))
    expect(saveCreation).toHaveBeenCalledWith(expect.any(Blob), 'Blank · 1 photo creation', 'blank-1', { kind: 'personal' })
    expect(await screen.findByText('Your image is now in My gallery.')).toBeInTheDocument()
  })

  it('saves into the chosen event and says so', async () => {
    const user = userEvent.setup()
    setup([personal, wedding])
    await user.selectOptions(screen.getByLabelText('Save to'), 'e1')
    expect(screen.getByText(/goes into the event gallery, where your team can see it/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save to event' }))
    expect(saveCreation).toHaveBeenCalledWith(expect.any(Blob), expect.any(String), 'blank-1', { kind: 'event', workspaceId: 'ws', folderId: 'f1' })
    expect(await screen.findByText('Your image is now in Smith Wedding · Booth Co.')).toBeInTheDocument()
  })

  it('allows saving again after switching destination', async () => {
    const user = userEvent.setup()
    setup([personal, wedding])
    await user.click(screen.getByRole('button', { name: 'Save to gallery' }))
    expect(await screen.findByRole('button', { name: 'Saved to gallery' })).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Save to'), 'e1')
    expect(screen.getByRole('button', { name: 'Save to event' })).toBeEnabled()
  })

  it('reports a failed save and keeps the picture downloadable', async () => {
    vi.mocked(saveCreation).mockRejectedValue(new Error('Workspace limit of 2000 photos reached'))
    const user = userEvent.setup()
    setup([personal, wedding])
    await user.selectOptions(screen.getByLabelText('Save to'), 'e1')
    await user.click(screen.getByRole('button', { name: 'Save to event' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Workspace limit of 2000 photos reached')
    expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled()
  })
})

describe('Export for someone adding to an event', () => {
  const TOKEN = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b'
  beforeEach(() => window.sessionStorage.clear())

  it('shows nothing about an event unless the person arrived through its link', () => {
    setup([personal])
    expect(screen.queryByText(/Add to/)).not.toBeInTheDocument()
    expect(contribution.fetchContributionInfo).not.toHaveBeenCalled()
  })

  it('still lets a signed-out person download while offline, with the card explaining it could not check the event', async () => {
    window.sessionStorage.setItem('ephemora.pendingContribution', TOKEN)
    vi.mocked(contribution.fetchContributionInfo).mockRejectedValue(new contribution.ContributionError('offline', 0, 'network'))
    const user = userEvent.setup()
    setup([personal], false)
    expect(await screen.findByText(/Could not check this event/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Download PNG' }))
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.png$/))
  })

  it('adds a separate card for the event next to the gallery save, and leaving removes it', async () => {
    window.sessionStorage.setItem('ephemora.pendingContribution', TOKEN)
    vi.mocked(contribution.fetchContributionInfo).mockResolvedValue({
      event_name: 'Smith Wedding', state: 'open', expires_at: '2099-01-01T00:00:00Z', event_cap: 200, contributed_total: 0, my_count: 0, visibility: 'team',
      participants_can_delete: false, approve_first: false, view_token: null, signed_in: true, mine: [],
      limits: { max_photos_per_account: 3, max_photo_bytes: 26214400, allowed_types: ['image/png'], account_rate_seconds: 5 },
    })
    const user = userEvent.setup()
    setup([personal])
    expect(await screen.findByRole('button', { name: 'Save to Smith Wedding' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save to gallery' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'I am not adding to this event' }))
    expect(screen.queryByRole('button', { name: 'Save to Smith Wedding' })).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem('ephemora.pendingContribution')).toBeNull()
  })
})

describe('Export start over', () => {
  it('asks before clearing the photos', async () => {
    const user = userEvent.setup()
    setup([personal])
    await user.click(screen.getByRole('button', { name: /Start over/ }))
    expect(screen.getByRole('dialog', { name: 'Start over?' })).toBeInTheDocument()
  })
})
