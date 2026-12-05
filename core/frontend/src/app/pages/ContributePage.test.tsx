// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContributePage } from './ContributePage'
import * as api from '../../features/contributions/participantApi'
import { pendingContribution } from '../../features/contributions/pendingContribution'
import { useAuth } from '../../features/auth/authContext'

vi.mock('../../features/auth/authContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../features/contributions/participantApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../features/contributions/participantApi')>()),
  fetchContributionInfo: vi.fn(), fetchOwnPhoto: vi.fn(), deleteContribution: vi.fn(),
}))

const TOKEN = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b'
const info = (over: Partial<api.ContributionInfo> = {}): api.ContributionInfo => ({
  event_name: 'Smith Wedding', state: 'open', expires_at: '2099-01-01T00:00:00Z', event_cap: 200, contributed_total: 4, my_count: 0,
  visibility: 'team', participants_can_delete: false, approve_first: false, view_token: null, signed_in: false, mine: [],
  limits: { max_photos_per_account: 3, max_photo_bytes: 26214400, allowed_types: ['image/png'], account_rate_seconds: 5 }, ...over,
})
const onStart = vi.fn()
const onLogin = vi.fn()
const setup = (signedIn = false, token: string | null = TOKEN) => {
  vi.mocked(useAuth).mockReturnValue({ user: signedIn ? ({ id: 'me' } as never) : null, loading: false } as never)
  return render(<ContributePage token={token} onStart={onStart} onLogin={onLogin} />)
}

beforeEach(() => {
  vi.resetAllMocks()
  window.sessionStorage.clear()
  vi.mocked(api.fetchContributionInfo).mockResolvedValue(info())
  vi.mocked(api.fetchOwnPhoto).mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }))
})

describe('an open event', () => {
  it('names the event, explains the steps and what happens to a photo, and remembers the link', async () => {
    setup()
    expect(await screen.findByRole('heading', { name: 'Smith Wedding' })).toBeInTheDocument()
    expect(screen.getByText(/You do not need an account for this/)).toBeInTheDocument()
    expect(screen.getByText(/The host and their team will see your photo/)).toBeInTheDocument()
    expect(screen.getByText(/Each guest can add up to 3 photos/)).toBeInTheDocument()
    expect(pendingContribution()).toBe(TOKEN)
  })

  it('starts the normal journey without asking anyone to sign in first', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Make a photo' }))
    expect(onStart).toHaveBeenCalled()
    expect(onLogin).not.toHaveBeenCalled()
  })

  it('offers sign-in for a signed-out visitor, and not for someone already signed in', async () => {
    const user = userEvent.setup()
    const { unmount } = setup(false)
    await user.click(await screen.findByRole('button', { name: 'Sign in first' }))
    expect(onLogin).toHaveBeenCalled()
    unmount()
    setup(true)
    await screen.findByRole('heading', { name: 'Smith Wedding' })
    expect(screen.queryByRole('button', { name: 'Sign in first' })).not.toBeInTheDocument()
  })

  it('links to the event gallery only when the host lets anyone with the link see it', async () => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ visibility: 'link', view_token: 'view-1' }))
    setup()
    expect(await screen.findByRole('link', { name: 'See the event gallery' })).toHaveAttribute('href', '/share/view-1')
  })
})

describe('an event that is not accepting photos', () => {
  const cases: [api.ContributionState, RegExp][] = [
    ['disabled', /switched off photo sharing/], ['expired', /link has expired/], ['archived', /event is closed/],
    ['blocked', /cannot add photos/], ['full', /photo limit/], ['account_limit', /most photos allowed/],
  ]
  it.each(cases)('explains %s, with no way to start', async (state, pattern) => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ state }))
    setup()
    expect(await screen.findByText(pattern)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Make a photo' })).not.toBeInTheDocument()
  })
})

describe('a link that does not work', () => {
  it('says the link is not valid when the address holds no token, without asking the server', () => {
    setup(false, null)
    expect(screen.getByRole('alert')).toHaveTextContent('This link is not valid')
    expect(api.fetchContributionInfo).not.toHaveBeenCalled()
  })

  it('says so when the host replaced the link, and does not remember it', async () => {
    vi.mocked(api.fetchContributionInfo).mockRejectedValue(new api.ContributionError('This link is not valid', 404))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('host has replaced it')
    expect(pendingContribution()).toBeNull()
  })

  it('offers another try when the event cannot be reached', async () => {
    const user = userEvent.setup()
    vi.mocked(api.fetchContributionInfo).mockRejectedValueOnce(new api.ContributionError('offline', 0, 'network'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Smith Wedding' })).toBeInTheDocument()
  })
})

describe('a guest’s own photos', () => {
  const mine = [{ id: 'p1', title: 'Cake', created_at: '2026-12-02T00:00:00Z', review_status: 'approved' as const }, { id: 'p2', title: 'Dance', created_at: '2026-12-02T00:01:00Z', review_status: 'pending' as const }]

  it('shows them, with the ones waiting for the host marked', async () => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ signed_in: true, visibility: 'own', my_count: 2, mine }))
    setup(true)
    expect(await screen.findByRole('heading', { name: 'Your photos' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByAltText('Cake')).toHaveAttribute('src', 'blob:preview'))
    expect(screen.getByText('Waiting for the host')).toBeInTheDocument()
    expect(api.fetchOwnPhoto).toHaveBeenCalledWith(TOKEN, 'p1')
  })

  it('offers delete only when the host allows it, and asks first', async () => {
    const user = userEvent.setup()
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ signed_in: true, visibility: 'own', my_count: 2, mine, participants_can_delete: true }))
    vi.mocked(api.deleteContribution).mockResolvedValue()
    setup(true)
    await user.click(await screen.findByRole('button', { name: 'Delete Cake' }))
    expect(api.deleteContribution).not.toHaveBeenCalled()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete photo' }))
    expect(api.deleteContribution).toHaveBeenCalledWith(TOKEN, 'p1')
  })

  it('has no delete buttons when the host has not allowed it', async () => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ signed_in: true, visibility: 'own', my_count: 2, mine }))
    setup(true)
    await screen.findByRole('heading', { name: 'Your photos' })
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
  })

  it('explains why nothing is listed when the host shows photos to the team only', async () => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ signed_in: true, visibility: 'team', my_count: 2, mine: [] }))
    setup(true)
    expect(await screen.findByText(/You have added 2\. The host chose to show photos to their team only/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Your photos' })).not.toBeInTheDocument()
  })
})
