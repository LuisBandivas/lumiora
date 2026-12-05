// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContributeCard } from './ContributeCard'
import * as api from './participantApi'
import { useAuth } from '../auth/authContext'

vi.mock('../auth/authContext', () => ({ useAuth: vi.fn() }))
vi.mock('./participantApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./participantApi')>()),
  fetchContributionInfo: vi.fn(), uploadContribution: vi.fn(),
}))

const info = (over: Partial<api.ContributionInfo> = {}): api.ContributionInfo => ({
  event_name: 'Smith Wedding', state: 'open', expires_at: '2099-01-01T00:00:00Z', event_cap: 200, contributed_total: 4, my_count: 1,
  visibility: 'own', participants_can_delete: false, approve_first: false, view_token: null, signed_in: true, mine: [],
  limits: { max_photos_per_account: 3, max_photo_bytes: 26214400, allowed_types: ['image/png'], account_rate_seconds: 5 }, ...over,
})
const PNG = new Blob(['png'], { type: 'image/png' })
const onLogin = vi.fn()
const onLeave = vi.fn()
const getPng = vi.fn()

const setup = (signedIn = true) => {
  vi.mocked(useAuth).mockReturnValue({ user: signedIn ? ({ id: 'me' } as never) : null } as never)
  render(<ContributeCard token="tok" templateId="blank-1" templateName="Blank" getPng={getPng} onLogin={onLogin} onLeave={onLeave} />)
}

beforeEach(() => {
  vi.resetAllMocks()
  getPng.mockResolvedValue(PNG)
  vi.mocked(api.fetchContributionInfo).mockResolvedValue(info())
  vi.mocked(api.uploadContribution).mockResolvedValue({ id: 'p1', review_status: 'approved' })
})

describe('what the guest is told before saving', () => {
  it('names the event, the limits, who sees the photo and whether they can delete it', async () => {
    setup()
    expect(await screen.findByText('Add to Smith Wedding')).toBeInTheDocument()
    expect(screen.getByText('Each guest can add up to 3 photos to this event, up to 25 MB each.')).toBeInTheDocument()
    expect(screen.getByText(/Other guests will not; you can see your own/)).toBeInTheDocument()
    expect(screen.getByText(/You cannot delete it yourself/)).toBeInTheDocument()
    expect(screen.getByText('You have added 1 of 3.')).toBeInTheDocument()
  })

  it('mentions that the host checks photos first when they do', async () => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ approve_first: true, participants_can_delete: true }))
    setup()
    expect(await screen.findByText('The host checks photos before they appear.')).toBeInTheDocument()
    expect(screen.getByText(/You can delete your photo later/)).toBeInTheDocument()
  })
})

describe('saving', () => {
  it('uploads the finished photo and says the host can see it', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Save to Smith Wedding' }))
    expect(api.uploadContribution).toHaveBeenCalledWith('tok', PNG, 'Blank photo', 'blank-1')
    expect(await screen.findByText('Saved. The host can see it now.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Added to Smith Wedding' })).toBeDisabled()
  })

  it('says the host will check it first when photos are held', async () => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ approve_first: true }))
    vi.mocked(api.uploadContribution).mockResolvedValue({ id: 'p1', review_status: 'pending' })
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Save to Smith Wedding' }))
    expect(await screen.findByText('Saved. The host will check it before it appears.')).toBeInTheDocument()
  })

  it('asks a signed-out visitor to sign in and uploads nothing', async () => {
    const user = userEvent.setup()
    setup(false)
    await user.click(await screen.findByRole('button', { name: 'Sign in to add to Smith Wedding' }))
    expect(onLogin).toHaveBeenCalled()
    expect(api.uploadContribution).not.toHaveBeenCalled()
  })

  it('looks again after a refusal so the card shows the true state', async () => {
    const user = userEvent.setup()
    vi.mocked(api.uploadContribution).mockRejectedValue(new api.ContributionError('x', 409, 'ED006'))
    setup()
    const save = await screen.findByRole('button', { name: 'Save to Smith Wedding' })
    // By the time the refusal arrives, the event reports itself full.
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ state: 'full' }))
    await user.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('This event has reached its photo limit.')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save to Smith Wedding' })).toBeDisabled())
    expect(screen.getByText(/so no more photos can be added/)).toBeInTheDocument()
  })

  it('keeps the photo and explains when the network fails, without re-checking the event', async () => {
    const user = userEvent.setup()
    vi.mocked(api.uploadContribution).mockRejectedValue(new api.ContributionError('Could not reach Ephemora. Your photo is still here; check your connection and try again.', 0, 'network'))
    setup()
    await user.click(await screen.findByRole('button', { name: 'Save to Smith Wedding' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your photo is still here')
    expect(api.fetchContributionInfo).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Save to Smith Wedding' })).toBeEnabled()
  })
})

describe('when saving is not possible', () => {
  const cases: [api.ContributionState, RegExp][] = [
    ['disabled', /switched off photo sharing/], ['expired', /link has expired/], ['archived', /event is closed/],
    ['blocked', /cannot add photos/], ['full', /photo limit/], ['account_limit', /most photos allowed/],
  ]
  it.each(cases)('explains %s and disables saving', async (state, pattern) => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ state }))
    setup()
    expect(await screen.findByText(pattern)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save to Smith Wedding' })).toBeDisabled()
    expect(screen.queryByText(/Other guests will not/)).not.toBeInTheDocument()
  })

  it('does not offer to sign in for an event that is not accepting photos', async () => {
    vi.mocked(api.fetchContributionInfo).mockResolvedValue(info({ state: 'expired', signed_in: false }))
    setup(false)
    expect(await screen.findByRole('button', { name: 'Sign in to add to Smith Wedding' })).toBeDisabled()
  })

  it('says so when the link is no longer valid', async () => {
    vi.mocked(api.fetchContributionInfo).mockRejectedValue(new api.ContributionError('This link is not valid', 404))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer valid')
  })

  it('offers another try when the event cannot be checked', async () => {
    const user = userEvent.setup()
    vi.mocked(api.fetchContributionInfo).mockRejectedValueOnce(new api.ContributionError('offline', 0, 'network'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Your photo is safe')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Add to Smith Wedding')).toBeInTheDocument()
  })
})

describe('leaving', () => {
  it('lets the person say they are not adding to this event', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'I am not adding to this event' }))
    expect(onLeave).toHaveBeenCalled()
  })
})
