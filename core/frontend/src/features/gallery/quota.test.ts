import { describe, expect, it } from 'vitest'
import { quotaStatus } from './quota'

describe('quotaStatus', () => {
  it('says nothing while there is plenty of room', () => {
    expect(quotaStatus(3, 25)).toMatchObject({ remaining: 22, near: false, full: false, message: '' })
  })

  it('warns in the last fifth of the allowance', () => {
    expect(quotaStatus(20, 25)).toMatchObject({ remaining: 5, near: true, full: false, message: '5 saves left.' })
    expect(quotaStatus(24, 25).message).toBe('1 save left.')
  })

  it('does not warn just before the warning zone', () => {
    expect(quotaStatus(19, 25).near).toBe(false)
  })

  it('tells the person what to do when full, even if over the limit', () => {
    expect(quotaStatus(25, 25)).toMatchObject({ remaining: 0, full: true, near: false })
    expect(quotaStatus(27, 25).remaining).toBe(0)
    expect(quotaStatus(25, 25).message).toContain('Delete a creation')
  })
})
