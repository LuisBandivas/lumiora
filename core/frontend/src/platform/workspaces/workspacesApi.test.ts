import { describe, expect, it } from 'vitest'
import { friendlyMessage, inviteLink, toWorkspaces } from './workspacesApi'

describe('toWorkspaces', () => {
  it('puts the personal workspace first, then business workspaces by name', () => {
    const list = toWorkspaces([
      { role: 'admin', workspace: { id: 'b2', kind: 'business', name: 'Zed Booths' } },
      { role: 'owner', workspace: { id: 'p', kind: 'personal', name: 'Personal' } },
      { role: 'owner', workspace: { id: 'b1', kind: 'business', name: 'Alpha Booths' } },
    ])
    expect(list.map((w) => w.id)).toEqual(['p', 'b1', 'b2'])
    expect(list[2]).toEqual({ id: 'b2', kind: 'business', name: 'Zed Booths', role: 'admin' })
  })

  it('drops memberships whose workspace is not readable', () => {
    expect(toWorkspaces([{ role: 'viewer', workspace: null }])).toEqual([])
  })
})

describe('friendlyMessage', () => {
  it('replaces permission errors with a plain sentence', () => {
    expect(friendlyMessage({ code: '42501', message: 'Not allowed' })).toBe('You do not have permission to do that.')
  })
  it('passes through messages the database wrote for people', () => {
    expect(friendlyMessage({ code: '22023', message: 'Enter a valid email address' })).toBe('Enter a valid email address')
    expect(friendlyMessage({ code: 'P0002', message: 'This invitation is invalid or has expired' })).toBe('This invitation is invalid or has expired')
    expect(friendlyMessage({ code: '23505', message: 'That person is already a member' })).toBe('That person is already a member')
    expect(friendlyMessage({ code: '55006', message: 'Delete the photos in this event first' })).toBe('Delete the photos in this event first')
  })
  it('hides unexpected errors', () => {
    expect(friendlyMessage({ message: 'TypeError: Failed to fetch' })).toBe('Something went wrong. Please try again.')
    expect(friendlyMessage({ code: 'XX000', message: 'internal detail' })).toBe('Something went wrong. Please try again.')
  })
})

describe('inviteLink', () => {
  it('builds an absolute link to the invite page', () => {
    expect(inviteLink('abc', 'https://ephemora.example')).toBe('https://ephemora.example/invite/abc')
  })
})
