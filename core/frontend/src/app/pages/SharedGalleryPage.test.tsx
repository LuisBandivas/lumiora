// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SharedGalleryPage } from './SharedGalleryPage'

const TOKEN = '11111111-1111-4111-8111-111111111111'
const images = [{ id: 'a', title: 'Cake', created_at: '2026-12-01' }, { id: 'b', title: 'Friends', created_at: '2026-12-02' }]

function respond(body: unknown, ok = true) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: () => Promise.resolve(body) }))
}

beforeEach(() => { vi.stubEnv('VITE_SUPABASE_URL', 'https://api.test') })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('a personal share (no brand)', () => {
  it('asks the share function for this token without caching, and shows a loading state first', async () => {
    respond({ title: 'Holidays', kind: 'folder', brand: null, images })
    render(<SharedGalleryPage token={TOKEN} />)
    expect(screen.getByRole('status')).toHaveTextContent('Opening shared images')
    await screen.findByRole('heading', { name: 'Holidays' })
    expect(fetch).toHaveBeenCalledWith(`https://api.test/functions/v1/shared-gallery?token=${TOKEN}`, expect.objectContaining({ cache: 'no-store' }))
  })

  it('keeps the Ephemora look: the "Shared from Ephemora" label and no logo', async () => {
    respond({ title: 'Holidays', kind: 'folder', brand: null, images })
    render(<SharedGalleryPage token={TOKEN} />)
    await screen.findByRole('heading', { name: 'Holidays' })
    expect(screen.getByText('Shared from Ephemora')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /logo/i })).not.toBeInTheDocument()
  })

  it('shows each image as a thumbnail from the share function with its title', async () => {
    respond({ title: 'Holidays', kind: 'folder', brand: null, images })
    render(<SharedGalleryPage token={TOKEN} />)
    const cake = await screen.findByRole('img', { name: 'Cake' })
    expect(cake).toHaveAttribute('src', `https://api.test/functions/v1/shared-gallery?token=${TOKEN}&image=a&size=thumb`)
    expect(screen.getByText('Friends')).toBeInTheDocument()
  })

  it('says so when the folder is empty', async () => {
    respond({ title: 'Holidays', kind: 'folder', brand: null, images: [] })
    render(<SharedGalleryPage token={TOKEN} />)
    expect(await screen.findByText('This folder has no images right now.')).toBeInTheDocument()
  })

  it('shows the server message when the link is unavailable', async () => {
    respond({ error: 'This link is no longer available' }, false)
    render(<SharedGalleryPage token={TOKEN} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('This link is no longer available')
  })
})

describe('which host is sent to the share function', () => {
  const brand = { name: 'Golden Hour Booths', accent: null, welcome: null, hasLogo: true }

  it('sends nothing extra on Ephemora\'s own address', async () => {
    respond({ title: 'Smith Wedding', kind: 'folder', brand, images })
    render(<SharedGalleryPage token={TOKEN} />)
    await screen.findByRole('heading', { name: 'Smith Wedding' })
    expect(vi.mocked(fetch).mock.calls[0][0]).not.toContain('host=')
    expect(screen.getByRole('img', { name: 'Cake' }).getAttribute('src')).not.toContain('host=')
  })

  it('sends the custom domain with the page request, every thumbnail and the logo', async () => {
    respond({ title: 'Smith Wedding', kind: 'folder', brand, images })
    render(<SharedGalleryPage token={TOKEN} host="photos.studio.com" />)
    await screen.findByRole('heading', { name: 'Smith Wedding' })
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe(`https://api.test/functions/v1/shared-gallery?token=${TOKEN}&host=photos.studio.com`)
    expect(screen.getByRole('img', { name: 'Cake' })).toHaveAttribute('src', `https://api.test/functions/v1/shared-gallery?token=${TOKEN}&host=photos.studio.com&image=a&size=thumb`)
    expect(screen.getByRole('img', { name: 'Golden Hour Booths logo' })).toHaveAttribute('src', `https://api.test/functions/v1/shared-gallery?token=${TOKEN}&host=photos.studio.com&asset=logo`)
  })

  it('shows the not-available message when the function refuses the host', async () => {
    respond({ error: 'This link is no longer available' }, false)
    render(<SharedGalleryPage token={TOKEN} host="photos.studio.com" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('This link is no longer available')
  })
})

describe('a business share (brand)', () => {
  const brand = { name: 'Golden Hour Booths', accent: '#102a43', welcome: 'Thanks for celebrating with us', hasLogo: true }

  it('shows the business name, welcome message and logo from the share function', async () => {
    respond({ title: 'Smith Wedding', kind: 'folder', brand, images })
    render(<SharedGalleryPage token={TOKEN} />)
    await screen.findByRole('heading', { name: 'Smith Wedding' })
    expect(screen.getByText('Golden Hour Booths')).toBeInTheDocument()
    expect(screen.getByText('Thanks for celebrating with us')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Golden Hour Booths logo' })).toHaveAttribute('src', `https://api.test/functions/v1/shared-gallery?token=${TOKEN}&asset=logo`)
    expect(screen.queryByText('Shared from Ephemora')).not.toBeInTheDocument()
  })

  it('paints the band with the accent and readable text', async () => {
    respond({ title: 'Smith Wedding', kind: 'folder', brand, images })
    render(<SharedGalleryPage token={TOKEN} />)
    const band = (await screen.findByText('Golden Hour Booths')).closest('header')
    expect(band).toHaveStyle({ backgroundColor: '#102a43', color: '#ffffff' })
  })

  it('switches to black text on a light accent so it stays readable', async () => {
    respond({ title: 'Smith Wedding', kind: 'folder', brand: { ...brand, accent: '#f5e6c8' }, images })
    render(<SharedGalleryPage token={TOKEN} />)
    const band = (await screen.findByText('Golden Hour Booths')).closest('header')
    expect(band).toHaveStyle({ backgroundColor: '#f5e6c8', color: '#000000' })
  })

  it('shows no logo image when the business has none, and no message when it has none', async () => {
    respond({ title: 'Smith Wedding', kind: 'folder', brand: { name: 'Golden Hour Booths', accent: null, welcome: null, hasLogo: false }, images })
    render(<SharedGalleryPage token={TOKEN} />)
    await screen.findByRole('heading', { name: 'Smith Wedding' })
    expect(screen.queryByRole('img', { name: /logo/i })).not.toBeInTheDocument()
    expect(screen.getByText('Golden Hour Booths')).toBeInTheDocument()
  })

  it('always credits Ephemora', async () => {
    respond({ title: 'Smith Wedding', kind: 'folder', brand, images })
    render(<SharedGalleryPage token={TOKEN} />)
    await waitFor(() => expect(screen.getByText('Powered by Ephemora')).toBeInTheDocument())
  })
})
