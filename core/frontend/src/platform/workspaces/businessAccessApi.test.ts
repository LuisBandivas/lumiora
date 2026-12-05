import { describe, expect, it } from 'vitest'
import { toBusinessAccess, validateRequest } from './businessAccessApi'
import { friendlyMessage } from './workspacesApi'

describe('toBusinessAccess', () => {
  it('reads an approved account', () => {
    expect(toBusinessAccess([{ approved: true, request_status: 'approved', decision_reason: null, submitted_at: '2026-12-05T10:00:00Z' }]))
      .toEqual({ approved: true, requestStatus: 'approved', reason: null, submittedAt: '2026-12-05T10:00:00Z' })
  })

  it('reads a person who never asked', () => {
    expect(toBusinessAccess([{ approved: false, request_status: null, decision_reason: null, submitted_at: null }]))
      .toEqual({ approved: false, requestStatus: null, reason: null, submittedAt: null })
  })

  it('keeps the reason only for a declined request', () => {
    expect(toBusinessAccess([{ approved: false, request_status: 'declined', decision_reason: 'Not enough detail', submitted_at: null }]).reason).toBe('Not enough detail')
    expect(toBusinessAccess([{ approved: false, request_status: 'pending', decision_reason: 'stale', submitted_at: null }]).reason).toBeNull()
  })

  it('treats a missing answer as no access, never as approved', () => {
    expect(toBusinessAccess(null).approved).toBe(false)
    expect(toBusinessAccess([]).approved).toBe(false)
  })
})

describe('validateRequest', () => {
  const good = { businessName: 'Golden Hour Booths', contact: 'me@x.test', intendedUse: 'Weddings' }

  it('accepts a complete request', () => {
    expect(validateRequest(good)).toBe('')
  })

  it('asks for each missing field in turn', () => {
    expect(validateRequest({ ...good, businessName: '   ' })).toMatch(/business name/i)
    expect(validateRequest({ ...good, contact: 'x' })).toMatch(/reach you/i)
    expect(validateRequest({ ...good, intendedUse: ' ' })).toMatch(/how you plan to use/i)
  })
})

describe('friendlyMessage for the workspace limit', () => {
  it('passes the limit message through so people can read it', () => {
    expect(friendlyMessage({ code: '53400', message: 'You have reached the limit of 3 business workspaces' })).toBe('You have reached the limit of 3 business workspaces')
  })
})
