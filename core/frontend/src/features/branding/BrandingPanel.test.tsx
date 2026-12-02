// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Workspace } from '../../platform/workspaces/workspacesApi'
import * as api from './brandingApi'
import { BrandingPanel } from './BrandingPanel'

vi.mock('./brandingApi', () => ({
  getBranding: vi.fn(),
  saveBranding: vi.fn(),
  uploadLogo: vi.fn(),
  removeLogo: vi.fn(),
  logoUrl: vi.fn(),
}))

const owner: Workspace = { id: 'ws', kind: 'business', name: 'Golden Hour Booths', role: 'owner' }
const operator: Workspace = { ...owner, role: 'operator' }
const settings = { accent: '#102a43', welcome: 'Thanks for celebrating with us', hasLogo: false }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.getBranding).mockResolvedValue(settings)
  vi.mocked(api.saveBranding).mockResolvedValue(undefined)
  vi.mocked(api.uploadLogo).mockResolvedValue(undefined)
  vi.mocked(api.removeLogo).mockResolvedValue(undefined)
  vi.mocked(api.logoUrl).mockResolvedValue('https://files.test/logo?signed')
})

async function open(workspace = owner) {
  const user = userEvent.setup({ applyAccept: false })
  render(<BrandingPanel workspace={workspace} />)
  await screen.findByLabelText('Welcome message')
  return user
}

describe('BrandingPanel for an owner', () => {
  it('loads the saved colour and message into the form', async () => {
    await open()
    expect(screen.getByLabelText('Accent colour (hex)')).toHaveValue('#102a43')
    expect(screen.getByLabelText('Welcome message')).toHaveValue('Thanks for celebrating with us')
  })

  it('saves a new colour and message and says so', async () => {
    const user = await open()
    const colour = screen.getByLabelText('Accent colour (hex)')
    await user.clear(colour)
    await user.type(colour, '#336699')
    const message = screen.getByLabelText('Welcome message')
    await user.clear(message)
    await user.type(message, 'Hello there')
    await user.click(screen.getByRole('button', { name: 'Save branding' }))
    expect(api.saveBranding).toHaveBeenCalledWith('ws', '#336699', 'Hello there')
    expect(await screen.findByRole('status')).toHaveTextContent('Branding saved.')
  })

  it('does not allow saving until something changes', async () => {
    await open()
    expect(screen.getByRole('button', { name: 'Save branding' })).toBeDisabled()
  })

  it('explains an invalid colour and blocks saving', async () => {
    const user = await open()
    const colour = screen.getByLabelText('Accent colour (hex)')
    await user.clear(colour)
    await user.type(colour, 'red')
    expect(screen.getByText(/six-digit hex colour/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save branding' })).toBeDisabled()
  })

  it('clears the colour when the field is emptied', async () => {
    const user = await open()
    await user.clear(screen.getByLabelText('Accent colour (hex)'))
    await user.click(screen.getByRole('button', { name: 'Save branding' }))
    expect(api.saveBranding).toHaveBeenCalledWith('ws', null, 'Thanks for celebrating with us')
  })

  it('shows how many characters of the message are left', async () => {
    const user = await open()
    const message = screen.getByLabelText('Welcome message')
    await user.clear(message)
    await user.type(message, 'Hi')
    expect(screen.getByText('2 / 200')).toBeInTheDocument()
  })

  it('previews the client page as the person types', async () => {
    const user = await open()
    const message = screen.getByLabelText('Welcome message')
    await user.clear(message)
    await user.type(message, 'See you soon')
    const preview = screen.getByRole('region', { name: 'Preview of a client link' })
    expect(preview).toHaveTextContent('Golden Hour Booths')
    expect(preview).toHaveTextContent('See you soon')
    expect(preview).toHaveTextContent('Powered by Ephemora')
  })

  it('shows the error from the server and keeps the form', async () => {
    vi.mocked(api.saveBranding).mockRejectedValue(new Error('You do not have permission to do that.'))
    const user = await open()
    await user.type(screen.getByLabelText('Welcome message'), '!')
    await user.click(screen.getByRole('button', { name: 'Save branding' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have permission to do that.')
    expect(screen.getByLabelText('Welcome message')).toHaveValue('Thanks for celebrating with us!')
  })

  it('uploads a chosen logo', async () => {
    const user = await open()
    const file = new File(['x'], 'logo.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('Logo'), file)
    await waitFor(() => expect(api.uploadLogo).toHaveBeenCalledWith('ws', file))
    expect(await screen.findByRole('status')).toHaveTextContent('Logo updated.')
  })

  it('refuses an SVG logo without calling the server', async () => {
    const user = await open()
    await user.upload(screen.getByLabelText('Logo'), new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('PNG, JPEG or WebP')
    expect(api.uploadLogo).not.toHaveBeenCalled()
  })

  it('removes the logo when asked', async () => {
    vi.mocked(api.getBranding).mockResolvedValue({ ...settings, hasLogo: true })
    const user = await open()
    expect(await screen.findByRole('img', { name: 'Golden Hour Booths logo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove logo' }))
    expect(api.removeLogo).toHaveBeenCalledWith('ws')
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Golden Hour Booths logo' })).not.toBeInTheDocument())
  })
})

describe('BrandingPanel for someone who cannot edit', () => {
  it('shows a read-only note and no form', async () => {
    render(<BrandingPanel workspace={operator} />)
    expect(await screen.findByText(/Only owners and admins can change branding/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Welcome message')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save branding' })).not.toBeInTheDocument()
  })
})

describe('BrandingPanel loading', () => {
  it('offers to try again when the settings cannot load', async () => {
    vi.mocked(api.getBranding).mockRejectedValueOnce(new Error('Something went wrong. Please try again.'))
    const user = userEvent.setup()
    render(<BrandingPanel workspace={owner} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByLabelText('Welcome message')).toBeInTheDocument()
  })
})
