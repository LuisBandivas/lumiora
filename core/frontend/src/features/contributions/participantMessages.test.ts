import { describe, expect, it } from 'vitest'
import { ContributionError, type ContributionInfo } from './participantApi'
import { limitsLine, privacyNotice, saveErrorMessage, stateMessage } from './participantMessages'

describe('stateMessage', () => {
  it('has nothing to say when the event is open', () => expect(stateMessage('open')).toBeNull())

  it('gives every other state its own plain message', () => {
    const states = ['disabled', 'expired', 'archived', 'blocked', 'full', 'account_limit'] as const
    const messages = states.map((state) => stateMessage(state))
    expect(messages.every((message) => typeof message === 'string' && message.length > 20)).toBe(true)
    expect(new Set(messages).size).toBe(states.length)
  })
})

describe('saveErrorMessage', () => {
  const refused = (code: string, status = 403) => new ContributionError('server words', status, code)

  it('answers each refusal reason specifically', () => {
    const codes = ['ED001', 'ED002', 'ED003', 'ED004', 'ED005', 'ED006', 'ED007', 'ED008', 'too_large', 'type']
    const messages = codes.map((code) => saveErrorMessage(refused(code)))
    expect(new Set(messages).size).toBe(codes.length)
    expect(messages.join(' ')).not.toMatch(/server words/)
  })

  it('tells a signed-out person to sign in and a stale link to be replaced', () => {
    expect(saveErrorMessage(new ContributionError('x', 401))).toMatch(/Sign in/)
    expect(saveErrorMessage(new ContributionError('x', 404))).toMatch(/no longer valid/)
  })

  it('reassures that the photo is still there when the network fails or something unexpected happens', () => {
    expect(saveErrorMessage(new ContributionError('Could not reach Ephemora. Your photo is still here; check your connection and try again.', 0, 'network'))).toMatch(/still here/)
    expect(saveErrorMessage(new ContributionError('x', 500))).toMatch(/still here/)
    expect(saveErrorMessage(new Error('boom'))).toMatch(/still here/)
  })
})

describe('privacyNotice', () => {
  const lines = (visibility: ContributionInfo['visibility'], canDelete = false, approve = false) => privacyNotice({ visibility, participants_can_delete: canDelete, approve_first: approve })

  it('says who sees the photo for each visibility', () => {
    expect(lines('team')[0]).toMatch(/Other guests will not/)
    expect(lines('own')[0]).toMatch(/you can see your own/)
    expect(lines('link')[0]).toMatch(/anyone who has the event gallery link/)
  })

  it('says whether the guest can delete, and whether the host checks first', () => {
    expect(lines('team', true)[1]).toMatch(/You can delete your photo later/)
    expect(lines('team', false)[1]).toMatch(/ask the host to remove it/)
    expect(lines('team', false, true)).toContain('The host checks photos before they appear.')
    expect(lines('team')).toHaveLength(2)
  })
})

describe('limitsLine', () => {
  it('uses the numbers the function reported', () => {
    expect(limitsLine({ limits: { max_photos_per_account: 7, max_photo_bytes: 26214400, allowed_types: ['image/png'], account_rate_seconds: 5 } })).toBe('Each guest can add up to 7 photos to this event, up to 25 MB each.')
  })
})
