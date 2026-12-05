// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginScreen } from './LoginScreen'
import { useAuth } from './authContext'
import { PRIVACY_VERSION, TERMS_VERSION } from '../legal/legalContent'

vi.mock('./authContext', () => ({ useAuth: vi.fn() }))
vi.mock('../gallery/pendingExport', () => ({ clearPendingExport: vi.fn().mockResolvedValue(undefined) }))

const signUp = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  signUp.mockResolvedValue(true)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ external: { google: false } }) }))
  vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, configured: true, signUp, signInWithPassword: vi.fn(), signInWithGoogle: vi.fn() } as never)
})

async function fillSignUp(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('First Name'), 'Eva')
  await user.type(screen.getByLabelText('Last Name'), 'Moon')
  await user.type(screen.getByLabelText('Username'), 'evamoon')
  await user.type(screen.getByLabelText('Email address'), 'eva@example.test')
  await user.type(screen.getByLabelText('Password'), 'long-enough-password')
}

describe('sign-up agreement', () => {
  it('asks people to agree to the Terms and Privacy Policy, with links that open in a new tab', () => {
    render(<LoginScreen mode="signup" onClose={vi.fn()} onSwitchMode={vi.fn()} />)
    const box = screen.getByRole('checkbox', { name: /I agree to the Terms of Service and the Privacy Policy/ })
    expect(box).toBeRequired()
    expect(box).not.toBeChecked()
    const terms = screen.getByRole('link', { name: /Terms of Service/ })
    expect(terms).toHaveAttribute('href', '/terms')
    expect(terms).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('link', { name: /Privacy Policy/ })).toHaveAttribute('href', '/privacy')
  })

  it('does not create an account until the box is ticked', async () => {
    const user = userEvent.setup()
    render(<LoginScreen mode="signup" onClose={vi.fn()} onSwitchMode={vi.fn()} />)
    await fillSignUp(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(signUp).not.toHaveBeenCalled()
  })

  it('records the versions agreed to and the time, with the new account', async () => {
    const user = userEvent.setup()
    render(<LoginScreen mode="signup" onClose={vi.fn()} onSwitchMode={vi.fn()} />)
    await fillSignUp(user)
    await user.click(screen.getByRole('checkbox', { name: /I agree/ }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(signUp).toHaveBeenCalledTimes(1)
    const acceptance = signUp.mock.calls[0][0].acceptance
    expect(acceptance).toMatchObject({ terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION })
    expect(Number.isNaN(Date.parse(acceptance.terms_accepted_at))).toBe(false)
  })

  it('does not ask for the agreement when signing in', () => {
    render(<LoginScreen mode="login" onClose={vi.fn()} onSwitchMode={vi.fn()} />)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
})

describe('emailed code option', () => {
  it('is not offered unless the screen is told to offer it', () => {
    render(<LoginScreen mode="login" onClose={vi.fn()} onSwitchMode={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /sign-in code/i })).not.toBeInTheDocument()
  })

  it('replaces the password form with the code form and can go back', async () => {
    const user = userEvent.setup()
    render(<LoginScreen mode="login" onClose={vi.fn()} onSwitchMode={vi.fn()} offerEmailCode />)
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Email me a sign-in code instead' }))
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Email me a code' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back to sign in with a password' }))
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
  })

  it('keeps the password sign-in working when the option is offered', async () => {
    const signInWithPassword = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, configured: true, signUp, signInWithPassword, signInWithGoogle: vi.fn() } as never)
    const user = userEvent.setup()
    render(<LoginScreen mode="login" onClose={onClose} onSwitchMode={vi.fn()} offerEmailCode />)
    await user.type(screen.getByLabelText('Email address'), 'eva@example.test')
    await user.type(screen.getByLabelText('Password'), 'long-enough-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(signInWithPassword).toHaveBeenCalledWith('eva@example.test', 'long-enough-password')
    expect(onClose).toHaveBeenCalled()
  })
})
