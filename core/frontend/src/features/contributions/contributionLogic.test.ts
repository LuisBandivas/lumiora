import { describe, expect, it } from 'vitest'
import { contributeUrl, dateToExpiry, EVENT_CAP_MAX, expiryToDate, megabytes, parseCap, visibilityHelp } from './contributionLogic'

describe('expiry days', () => {
  it('ends the chosen day at midnight UTC, so the whole day counts', () => {
    expect(dateToExpiry('2026-12-20')).toBe('2026-12-21T00:00:00.000Z')
    expect(dateToExpiry('2026-12-31')).toBe('2027-01-01T00:00:00.000Z')
  })

  it('shows the stored moment as the last day, matching the database default', () => {
    expect(expiryToDate('2026-12-20T00:00:00+00:00')).toBe('2026-12-19')
    expect(expiryToDate(dateToExpiry('2026-12-20') as string)).toBe('2026-12-20')
  })

  it('refuses something that is not a day', () => {
    expect(dateToExpiry('')).toBeNull()
    expect(dateToExpiry('20-12-2026')).toBeNull()
  })
})

describe('parseCap', () => {
  it('treats blank as "use the default"', () => {
    expect(parseCap('')).toEqual({ ok: true, cap: null })
    expect(parseCap('  ')).toEqual({ ok: true, cap: null })
  })

  it('accepts whole numbers from 1 to the maximum', () => {
    expect(parseCap('1')).toEqual({ ok: true, cap: 1 })
    expect(parseCap(String(EVENT_CAP_MAX))).toEqual({ ok: true, cap: EVENT_CAP_MAX })
  })

  it('refuses zero, too many, decimals and words', () => {
    for (const value of ['0', String(EVENT_CAP_MAX + 1), '2.5', '-3', 'lots', '1e2']) expect(parseCap(value)).toEqual({ ok: false })
  })
})

describe('small helpers', () => {
  it('builds the guest address from the token', () => expect(contributeUrl('abc', 'https://app.test')).toBe('https://app.test/contribute/abc'))
  it('rounds bytes to megabytes', () => expect(megabytes(26214400)).toBe(25))
  it('explains each visibility choice in plain words', () => {
    expect(visibilityHelp('team')).toMatch(/team/)
    expect(visibilityHelp('own')).toMatch(/only the photos they added/)
    expect(visibilityHelp('link')).toMatch(/client link/)
  })
})
