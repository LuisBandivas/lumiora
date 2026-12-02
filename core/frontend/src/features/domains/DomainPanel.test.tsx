// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Workspace } from '../../platform/workspaces/workspacesApi'
import * as api from './domainsApi'
import { DomainPanel } from './DomainPanel'

vi.mock('./domainsApi', () => ({ getDomain: vi.fn(), addDomain: vi.fn(), removeDomain: vi.fn(), checkDomain: vi.fn() }))

const owner: Workspace = { id: 'ws', kind: 'business', name: 'Golden Hour Booths', role: 'owner' }
const operator: Workspace = { ...owner, role: 'operator' }
const pending = { host: 'photos.studio.com', challenge: 'abc123', status: 'pending' as const, lastError: null, lastCheckedAt: null }
const verified = { ...pending, status: 'verified' as const }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.getDomain).mockResolvedValue(null)
  vi.mocked(api.addDomain).mockResolvedValue(undefined)
  vi.mocked(api.removeDomain).mockResolvedValue(undefined)
})

describe('DomainPanel without a domain', () => {
  it('offers to add one and explains what it does', async () => {
    render(<DomainPanel workspace={owner} />)
    expect(await screen.findByLabelText('Address')).toBeInTheDocument()
    expect(screen.getByText(/Only your clients' shared galleries load there/)).toBeInTheDocument()
  })

  it('explains a bad address and does not allow adding it', async () => {
    const user = userEvent.setup()
    render(<DomainPanel workspace={owner} />)
    await user.type(await screen.findByLabelText('Address'), 'studio.com')
    expect(screen.getByText(/Use a subdomain such as photos.yourstudio.com/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add domain' })).toBeDisabled()
  })

  it('adds a pasted address in its clean form and then shows the DNS records to create', async () => {
    const user = userEvent.setup()
    render(<DomainPanel workspace={owner} />)
    await user.type(await screen.findByLabelText('Address'), 'https://Photos.Studio.com/')
    vi.mocked(api.getDomain).mockResolvedValue(pending)
    await user.click(screen.getByRole('button', { name: 'Add domain' }))
    expect(api.addDomain).toHaveBeenCalledWith('ws', 'photos.studio.com')
    expect(await screen.findByText('_ephemora-challenge.photos.studio.com')).toBeInTheDocument()
  })

  it('shows the server message when the address is taken', async () => {
    vi.mocked(api.addDomain).mockRejectedValue(new Error('That address is already in use'))
    const user = userEvent.setup()
    render(<DomainPanel workspace={owner} />)
    await user.type(await screen.findByLabelText('Address'), 'photos.studio.com')
    await user.click(screen.getByRole('button', { name: 'Add domain' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That address is already in use')
  })
})

describe('DomainPanel while pending', () => {
  beforeEach(() => vi.mocked(api.getDomain).mockResolvedValue(pending))

  it('lists the TXT and CNAME records to add', async () => {
    render(<DomainPanel workspace={owner} />)
    expect(await screen.findByText('Not verified yet')).toBeInTheDocument()
    expect(screen.getByText('_ephemora-challenge.photos.studio.com')).toBeInTheDocument()
    expect(screen.getByDisplayValue('abc123')).toBeInTheDocument()
    expect(screen.getByDisplayValue('cname.vercel-dns.com')).toBeInTheDocument()
  })

  it('shows what the last check found missing', async () => {
    vi.mocked(api.getDomain).mockResolvedValue({ ...pending, lastError: 'The TXT record was not found with the expected value.' })
    render(<DomainPanel workspace={owner} />)
    expect(await screen.findByText(/The TXT record was not found/)).toBeInTheDocument()
  })

  it('checks now and reports a failed check without leaving the screen', async () => {
    vi.mocked(api.checkDomain).mockResolvedValue({ status: 'pending', txt: true, cname: false, message: 'photos.studio.com does not point to cname.vercel-dns.com.' })
    const user = userEvent.setup()
    render(<DomainPanel workspace={owner} />)
    await user.click(await screen.findByRole('button', { name: 'Check now' }))
    expect(api.checkDomain).toHaveBeenCalledWith('ws')
    expect(await screen.findByRole('status')).toHaveTextContent('does not point to cname.vercel-dns.com')
    expect(screen.getByText('Not verified yet')).toBeInTheDocument()
  })

  it('moves to the verified view when the check succeeds', async () => {
    vi.mocked(api.checkDomain).mockResolvedValue({ status: 'verified', txt: true, cname: true, message: 'Verified.' })
    const user = userEvent.setup()
    render(<DomainPanel workspace={owner} />)
    const button = await screen.findByRole('button', { name: 'Check now' })
    vi.mocked(api.getDomain).mockResolvedValue(verified)
    await user.click(button)
    expect(await screen.findByText('Verified')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Client links now use this address')
  })

  it('shows the message when checks come too fast or DNS cannot be reached', async () => {
    vi.mocked(api.checkDomain).mockRejectedValue(new Error('Please wait a few seconds before checking again'))
    const user = userEvent.setup()
    render(<DomainPanel workspace={owner} />)
    await user.click(await screen.findByRole('button', { name: 'Check now' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Please wait a few seconds')
  })
})

describe('DomainPanel once verified', () => {
  beforeEach(() => vi.mocked(api.getDomain).mockResolvedValue(verified))

  it('says links now use the address, and that it must also be connected to hosting', async () => {
    render(<DomainPanel workspace={owner} />)
    expect(await screen.findByText('Verified')).toBeInTheDocument()
    expect(screen.getByText(/Client links in this workspace now use photos\.studio\.com/)).toBeInTheDocument()
    expect(screen.getByText(/still has to be connected to Ephemora's hosting/)).toBeInTheDocument()
  })

  it('asks before removing, then removes and returns to the empty form', async () => {
    const user = userEvent.setup()
    render(<DomainPanel workspace={owner} />)
    await user.click(await screen.findByRole('button', { name: 'Remove domain…' }))
    expect(api.removeDomain).not.toHaveBeenCalled()
    vi.mocked(api.getDomain).mockResolvedValue(null)
    await user.click(screen.getByRole('button', { name: 'Remove domain' }))
    expect(api.removeDomain).toHaveBeenCalledWith('ws')
    expect(await screen.findByLabelText('Address')).toBeInTheDocument()
  })
})

describe('DomainPanel for someone who cannot manage it', () => {
  it('shows a read-only note and loads nothing', async () => {
    render(<DomainPanel workspace={operator} />)
    expect(await screen.findByText(/Only owners and admins can manage the custom domain/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Address')).not.toBeInTheDocument()
    expect(api.getDomain).not.toHaveBeenCalled()
  })
})

describe('DomainPanel loading', () => {
  it('offers to try again when the domain cannot load', async () => {
    vi.mocked(api.getDomain).mockRejectedValueOnce(new Error('Something went wrong. Please try again.'))
    const user = userEvent.setup()
    render(<DomainPanel workspace={owner} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByLabelText('Address')).toBeInTheDocument()
  })
})
