import { describe, expect, it } from 'vitest'
import { isAppHost } from '../../platform/hosts'
import { challengeName, hostProblem, normalizeHost, shareUrl } from './domainLogic'

describe('isAppHost', () => {
  it.each(['localhost', '127.0.0.1', 'ephemora.vercel.app', 'ephemora-git-dev-luis.vercel.app', 'LOCALHOST'])('treats %s as Ephemora\'s own', (host) => {
    expect(isAppHost(host)).toBe(true)
  })
  it.each(['photos.studio.com', 'vercel.app.studio.com', 'notvercel.app'])('treats %s as a custom host', (host) => {
    expect(isAppHost(host)).toBe(false)
  })
  it('also accepts configured extra hosts', () => {
    expect(isAppHost('app.ephemora.com', ['app.ephemora.com'])).toBe(true)
    expect(isAppHost('app.ephemora.com', [])).toBe(false)
  })
})

describe('shareUrl', () => {
  it('uses the custom domain when there is one', () => {
    expect(shareUrl('tok', 'https://ephemora.vercel.app', 'photos.studio.com')).toBe('https://photos.studio.com/share/tok')
  })
  it('uses the current address otherwise', () => {
    expect(shareUrl('tok', 'https://ephemora.vercel.app', null)).toBe('https://ephemora.vercel.app/share/tok')
  })
})

describe('normalizeHost', () => {
  it('lower-cases and trims', () => {
    expect(normalizeHost('  Photos.Studio.com ')).toBe('photos.studio.com')
  })
  it('drops a pasted scheme, path and trailing slash', () => {
    expect(normalizeHost('https://photos.studio.com/')).toBe('photos.studio.com')
    expect(normalizeHost('http://photos.studio.com/gallery?x=1')).toBe('photos.studio.com')
  })
})

describe('hostProblem', () => {
  it.each(['photos.studio.com', 'gallery.my-studio.co.uk'])('accepts %s', (host) => {
    expect(hostProblem(host)).toBeNull()
  })
  it('asks for a subdomain when given an apex domain', () => {
    expect(hostProblem('studio.com')).toMatch(/subdomain/i)
  })
  it.each(['photos.vercel.app', 'localhost', 'photos.localhost', '192.168.1.10', 'photos.studio.com:3000', 'photos..studio.com', '-a.studio.com', ''])('refuses %s', (host) => {
    expect(hostProblem(host)).not.toBeNull()
  })
})

describe('challengeName', () => {
  it('is the TXT record name for a host', () => {
    expect(challengeName('photos.studio.com')).toBe('_ephemora-challenge.photos.studio.com')
  })
})
