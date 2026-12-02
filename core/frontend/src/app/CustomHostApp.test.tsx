// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CustomHostApp } from './CustomHostApp'

const TOKEN = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ title: 'Smith Wedding', kind: 'folder', brand: { name: 'Golden Hour Booths', accent: null, welcome: null, hasLogo: false }, images: [] }) }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('CustomHostApp', () => {
  it('shows a share page, asking the function about this host', async () => {
    render(<CustomHostApp pathname={`/share/${TOKEN}`} host="photos.studio.com" />)
    expect(await screen.findByRole('heading', { name: 'Smith Wedding' })).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain('&host=photos.studio.com')
  })

  it.each(['/', '/gallery', '/business', '/create', '/login', '/invite/abc'])('shows only a notice at %s, never the app', (pathname) => {
    render(<CustomHostApp pathname={pathname} host="photos.studio.com" />)
    expect(screen.getByRole('heading', { name: 'This address only shows shared galleries' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })
})
