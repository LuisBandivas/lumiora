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
