// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import * as api from '../features/contributions/participantApi'
import { pendingContribution } from '../features/contributions/pendingContribution'
import { useAuth } from '../features/auth/authContext'

vi.mock('../features/auth/authContext', () => ({ useAuth: vi.fn() }))
vi.mock('../features/contributions/participantApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/contributions/participantApi')>()),
  fetchContributionInfo: vi.fn(),
}))
vi.mock('../features/session/useSessionPersistence', () => ({
  useSessionPersistence: () => ({ restoredAt: null, problem: null, dismissRestored: vi.fn(), clear: vi.fn() }),
}))
vi.mock('../features/events/useSaveOptions', () => ({ useSaveOptions: () => [] }))

const TOKEN = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b'
const info: api.ContributionInfo = {
  event_name: 'Smith Wedding', state: 'open', expires_at: '2099-01-01T00:00:00Z', event_cap: 200, contributed_total: 0, my_count: 0, visibility: 'team',
  participants_can_delete: false, approve_first: false, view_token: null, signed_in: false, mine: [],
  limits: { max_photos_per_account: 3, max_photo_bytes: 26214400, allowed_types: ['image/png'], account_rate_seconds: 5 },
}

beforeEach(() => {
  vi.resetAllMocks()
  window.sessionStorage.clear()
  window.history.pushState(null, '', `/contribute/${TOKEN}`)
  vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, sessionNotice: null, sendEmailCode: vi.fn(), verifyEmailCode: vi.fn(), signIn: vi.fn(), signUp: vi.fn(), signInWithGoogle: vi.fn(), signOut: vi.fn() } as never)
  vi.mocked(api.fetchContributionInfo).mockResolvedValue(info)
})

describe('arriving through a guest link', () => {
  it('opens the event page', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Smith Wedding' })).toBeInTheDocument()
  })

  it('offers an emailed code when the visitor signs in from the event page', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Sign in first' }))
    expect(await screen.findByRole('button', { name: 'Email me a sign-in code instead' })).toBeInTheDocument()
  })

  it('leaves the ordinary sign-in unchanged for everyone else', async () => {
    window.history.pushState(null, '', '/')
    const user = userEvent.setup()
    render(<App />)
    await user.click((await screen.findAllByRole('button', { name: /^(Log in|Sign in)$/ }))[0])
    expect(screen.queryByRole('button', { name: 'Email me a sign-in code instead' })).not.toBeInTheDocument()
  })

  it('starts the normal journey from "Make a photo", remembering the event for the Export screen', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Make a photo' }))
    expect(window.location.pathname).toBe('/create')
    expect(pendingContribution()).toBe(TOKEN)
  })
})
