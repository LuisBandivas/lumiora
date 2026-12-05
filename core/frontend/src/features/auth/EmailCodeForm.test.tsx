// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EmailCodeForm } from './EmailCodeForm'
import { useAuth } from './authContext'
import { PRIVACY_VERSION, TERMS_VERSION } from '../legal/legalContent'

vi.mock('./authContext', () => ({ useAuth: vi.fn() }))

const sendEmailCode = vi.fn()
const verifyEmailCode = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  sendEmailCode.mockResolvedValue(undefined)
  verifyEmailCode.mockResolvedValue(undefined)
  vi.mocked(useAuth).mockReturnValue({ sendEmailCode, verifyEmailCode } as never)
})
afterEach(() => vi.useRealTimers())

async function askForCode(user: ReturnType<typeof userEvent.setup>, address = 'eva@example.test') {
  await user.type(screen.getByLabelText('Email address'), address)
  await user.click(screen.getByRole('button', { name: 'Email me a code' }))
}

describe('asking for a code', () => {
  it('rejects an address that is clearly wrong and sends nothing', async () => {
    const user = userEvent.setup()
    render(<EmailCodeForm onBack={vi.fn()} />)
    await askForCode(user, 'eva')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.')
    expect(sendEmailCode).not.toHaveBeenCalled()
  })

  it('sends the trimmed address with the record of the terms agreed to, then asks for the code', async () => {
    const user = userEvent.setup()
    render(<EmailCodeForm onBack={vi.fn()} />)
    await askForCode(user, '  eva@example.test ')
    expect(sendEmailCode).toHaveBeenCalledTimes(1)
    expect(sendEmailCode.mock.calls[0][0]).toBe('eva@example.test')
    expect(sendEmailCode.mock.calls[0][1]).toMatchObject({ terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION })
    expect(screen.getByRole('status')).toHaveTextContent('eva@example.test')
    expect(screen.getByLabelText('Sign-in code')).toBeInTheDocument()
  })

  it('tells people that new addresses get an account, with links to the terms', () => {
    render(<EmailCodeForm onBack={vi.fn()} />)
    expect(screen.getByText(/It also creates your account/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy')
  })

  it('stays on the address step and explains when sending fails', async () => {
    sendEmailCode.mockRejectedValue(new Error('Failed to fetch'))
    const user = userEvent.setup()
    render(<EmailCodeForm onBack={vi.fn()} />)
    await askForCode(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not send a code to that address.')
    expect(screen.queryByLabelText('Sign-in code')).not.toBeInTheDocument()
  })

  it('says to wait when the service refuses because of asking too often', async () => {
    sendEmailCode.mockRejectedValue({ status: 429, message: 'rate limit' })
    const user = userEvent.setup()
    render(<EmailCodeForm onBack={vi.fn()} />)
    await askForCode(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('Please wait a minute')
  })
})

describe('entering the code', () => {
  async function toCodeStep() {
    const user = userEvent.setup()
    render(<EmailCodeForm onBack={vi.fn()} />)
    await askForCode(user)
    return user
  }

  it('accepts a pasted code with spaces and verifies it for that address', async () => {
    const user = await toCodeStep()
    await user.type(screen.getByLabelText('Sign-in code'), '123 456')
    expect(screen.getByLabelText('Sign-in code')).toHaveValue('123456')
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }))
    expect(verifyEmailCode).toHaveBeenCalledWith('eva@example.test', '123456')
  })

  it('asks for the whole code instead of sending a short one', async () => {
    const user = await toCodeStep()
    await user.type(screen.getByLabelText('Sign-in code'), '123')
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the 6-digit code')
    expect(verifyEmailCode).not.toHaveBeenCalled()
  })

  it('explains a wrong or expired code and lets the person try again', async () => {
    verifyEmailCode.mockRejectedValueOnce({ code: 'otp_expired', message: 'Token has expired or is invalid' })
    const user = await toCodeStep()
    await user.type(screen.getByLabelText('Sign-in code'), '000000')
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not right or has expired.')
    expect(screen.getByRole('button', { name: 'Verify and continue' })).toBeEnabled()
    await user.clear(screen.getByLabelText('Sign-in code'))
    await user.type(screen.getByLabelText('Sign-in code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }))
    expect(verifyEmailCode).toHaveBeenLastCalledWith('eva@example.test', '123456')
  })

  it('goes back to the address step for a different email', async () => {
    const user = await toCodeStep()
    await user.click(screen.getByRole('button', { name: 'Use a different email' }))
    expect(screen.getByLabelText('Email address')).toBeInTheDocument()
    expect(screen.queryByLabelText('Sign-in code')).not.toBeInTheDocument()
  })
})

describe('asking for another code', () => {
  it('makes the person wait, counts down, and then sends again', async () => {
    // Only the clock and the countdown interval are faked, so typing (which uses real timeouts) keeps working.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    const user = userEvent.setup()
    render(<EmailCodeForm onBack={vi.fn()} />)
    await askForCode(user)
    const wait = screen.getByRole('button', { name: /Send a new code in \d+s/ })
    expect(wait).toBeDisabled()
    expect(wait).toHaveTextContent('Send a new code in 60s')
    await act(async () => { vi.advanceTimersByTime(30_000) })
    expect(screen.getByRole('button', { name: /Send a new code in 30s/ })).toBeDisabled()
    await act(async () => { vi.advanceTimersByTime(30_000) })
    const resend = screen.getByRole('button', { name: 'Send a new code' })
    expect(resend).toBeEnabled()
    await user.click(resend)
    expect(sendEmailCode).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: /Send a new code in 60s/ })).toBeDisabled()
  })
})

describe('leaving', () => {
  it('goes back to the password form', async () => {
    const onBack = vi.fn()
    render(<EmailCodeForm onBack={onBack} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back to sign in with a password' }))
    expect(onBack).toHaveBeenCalled()
  })
})
