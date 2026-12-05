// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './authContext'
import { SESSION_ENDED_MESSAGE, expectSignOut } from './sessionEvents'

type Listener = (event: string, session: { user: { id: string } } | null) => void
const auth = vi.hoisted(() => ({
  listener: null as null | ((event: string, session: unknown) => void),
  session: { user: { id: 'u1' } } as { user: { id: string } } | null,
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
}))

vi.mock('./supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      onAuthStateChange: (callback: Listener) => {
        auth.listener = callback as never
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      },
      getSession: () => Promise.resolve({ data: { session: auth.session }, error: null }),
      signOut: vi.fn(),
      signInWithOtp: (...args: unknown[]) => auth.signInWithOtp(...args),
      verifyOtp: (...args: unknown[]) => auth.verifyOtp(...args),
    },
  },
}))

function Probe() {
  const { user, sessionNotice } = useAuth()
  return <p>{user ? 'in' : 'out'}|{sessionNotice ?? 'no notice'}</p>
}

const emit = (event: string, session: { user: { id: string } } | null) => act(() => { auth.listener?.(event, session) })

async function renderSignedIn() {
  render(<AuthProvider><Probe /></AuthProvider>)
  await waitFor(() => expect(screen.getByText(/^in\|/)).toBeInTheDocument())
}

beforeEach(() => {
  auth.listener = null
  auth.session = { user: { id: 'u1' } }
})

describe('AuthProvider emailed codes', () => {
  function Codes({ run }: { run: (auth: ReturnType<typeof useAuth>) => void }) {
    run(useAuth())
    return null
  }
  const setup = () => {
    let api!: ReturnType<typeof useAuth>
    render(<AuthProvider><Codes run={(value) => { api = value }} /></AuthProvider>)
    return () => api
  }

  it('asks Supabase to email a code, creating the account if the address is new, and stores the agreement', async () => {
    auth.signInWithOtp.mockResolvedValue({ error: null })
    const get = setup()
    await get().sendEmailCode('eva@example.test', { terms_version: 'v1', privacy_version: 'v1' })
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'eva@example.test',
      options: { shouldCreateUser: true, data: { terms_version: 'v1', privacy_version: 'v1' } },
    })
  })

  it('verifies the code as an email code for that address', async () => {
    auth.verifyOtp.mockResolvedValue({ error: null })
    const get = setup()
    await get().verifyEmailCode('eva@example.test', '123456')
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'eva@example.test', token: '123456', type: 'email' })
  })

  it('passes errors on so the form can explain them', async () => {
    auth.verifyOtp.mockResolvedValue({ error: { code: 'otp_expired', message: 'Token has expired or is invalid' } })
    auth.signInWithOtp.mockResolvedValue({ error: { status: 429, message: 'rate limit' } })
    const get = setup()
    await expect(get().verifyEmailCode('eva@example.test', '000000')).rejects.toMatchObject({ code: 'otp_expired' })
    await expect(get().sendEmailCode('eva@example.test', {})).rejects.toMatchObject({ status: 429 })
  })
})

describe('AuthProvider session notice', () => {
  it('explains an ended session while keeping the app usable', async () => {
    await renderSignedIn()
    emit('SIGNED_OUT', null)
    expect(screen.getByText(`out|${SESSION_ENDED_MESSAGE}`)).toBeInTheDocument()
  })

  it('stays quiet when the person chose to sign out', async () => {
    await renderSignedIn()
    expectSignOut()
    emit('SIGNED_OUT', null)
    expect(screen.getByText('out|no notice')).toBeInTheDocument()
  })

  it('clears the notice after signing in again', async () => {
    await renderSignedIn()
    emit('SIGNED_OUT', null)
    emit('SIGNED_IN', { user: { id: 'u2' } })
    expect(screen.getByText('in|no notice')).toBeInTheDocument()
  })

  it('does not announce a sign-out when nobody was signed in', async () => {
    auth.session = null
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByText('out|no notice')).toBeInTheDocument())
    emit('SIGNED_OUT', null)
    expect(screen.getByText('out|no notice')).toBeInTheDocument()
  })
})
