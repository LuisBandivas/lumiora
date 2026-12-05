// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RequestBusinessAccess } from './RequestBusinessAccess'
import * as api from '../../platform/workspaces/businessAccessApi'
import type { BusinessAccess } from '../../platform/workspaces/businessAccessApi'

vi.mock('../../platform/workspaces/businessAccessApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../platform/workspaces/businessAccessApi')>()),
  submitBusinessAccessRequest: vi.fn(),
}))

const none: BusinessAccess = { approved: false, requestStatus: null, reason: null, submittedAt: null }
const setup = (access: BusinessAccess = none) => {
  const onSubmitted = vi.fn()
  const onGallery = vi.fn()
  render(<RequestBusinessAccess access={access} email="me@x.test" onSubmitted={onSubmitted} onGallery={onGallery} />)
  return { onSubmitted, onGallery }
}

beforeEach(() => vi.resetAllMocks())

describe('RequestBusinessAccess form', () => {
  it('offers the account email as the contact and asks for the rest', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Request business access' })).toBeInTheDocument()
    expect(screen.getByLabelText('How can we reach you?')).toHaveValue('me@x.test')
    expect(screen.getByLabelText('Business name')).toHaveValue('')
  })

  it('sends a trimmed request and then asks the page to reload the state', async () => {
    vi.mocked(api.submitBusinessAccessRequest).mockResolvedValue(undefined)
    const user = userEvent.setup()
    const { onSubmitted } = setup()
    await user.type(screen.getByLabelText('Business name'), '  Golden Hour Booths ')
    await user.type(screen.getByLabelText('How will you use Ephemora?'), 'Weddings and corporate events')
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(api.submitBusinessAccessRequest).toHaveBeenCalledWith({ businessName: 'Golden Hour Booths', contact: 'me@x.test', intendedUse: 'Weddings and corporate events' })
    expect(onSubmitted).toHaveBeenCalled()
  })

  it('explains what is missing and sends nothing', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your business name.')
    expect(api.submitBusinessAccessRequest).not.toHaveBeenCalled()
  })

  it('shows the error when sending fails and keeps what was typed', async () => {
    vi.mocked(api.submitBusinessAccessRequest).mockRejectedValue(new Error('You already have a request waiting for review'))
    const user = userEvent.setup()
    const { onSubmitted } = setup()
    await user.type(screen.getByLabelText('Business name'), 'Booths')
    await user.type(screen.getByLabelText('How will you use Ephemora?'), 'Weddings')
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have a request waiting for review')
    expect(screen.getByLabelText('Business name')).toHaveValue('Booths')
    expect(onSubmitted).not.toHaveBeenCalled()
  })

  it('counts the characters of the description', async () => {
    const user = userEvent.setup()
    setup()
    await user.type(screen.getByLabelText('How will you use Ephemora?'), 'Weddings')
    expect(screen.getByText('8 of 1000 characters')).toBeInTheDocument()
  })
})

describe('RequestBusinessAccess states', () => {
  it('shows a waiting request instead of the form', () => {
    setup({ ...none, requestStatus: 'pending' })
    expect(screen.getByRole('heading', { name: 'Your request is being reviewed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('the result will show here')
  })

  it('shows why a request was declined and lets the person ask again', () => {
    setup({ ...none, requestStatus: 'declined', reason: 'Not enough detail' })
    expect(screen.getByText('Your last request was not approved.')).toBeInTheDocument()
    expect(screen.getByText('Not enough detail')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send request' })).toBeInTheDocument()
  })

  it('always leads back to My gallery', async () => {
    const { onGallery } = setup({ ...none, requestStatus: 'pending' })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Go to My gallery' }))
    expect(onGallery).toHaveBeenCalled()
  })
})
