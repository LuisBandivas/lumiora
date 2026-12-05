// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { forgetContribution, isContributeToken, pendingContribution, rememberContribution, tokenFromContributePath } from './pendingContribution'

const TOKEN = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b'

beforeEach(() => window.sessionStorage.clear())

describe('remembering the event', () => {
  it('keeps the token for this tab and forgets it on request', () => {
    expect(pendingContribution()).toBeNull()
    rememberContribution(TOKEN)
    expect(pendingContribution()).toBe(TOKEN)
    forgetContribution()
    expect(pendingContribution()).toBeNull()
  })

  it('ignores a stored value that is not a token', () => {
    window.sessionStorage.setItem('ephemora.pendingContribution', 'not-a-token')
    expect(pendingContribution()).toBeNull()
  })
})

describe('reading the address', () => {
  it('finds the token in a guest link', () => {
    expect(tokenFromContributePath(`/contribute/${TOKEN}`)).toBe(TOKEN)
    expect(tokenFromContributePath(`/contribute/${TOKEN}/`)).toBe(TOKEN)
  })

  it('refuses anything else', () => {
    for (const path of ['/contribute/', '/contribute/abc', `/contribute/${TOKEN}/extra`, `/share/${TOKEN}`, '/']) expect(tokenFromContributePath(path)).toBeNull()
    expect(isContributeToken(TOKEN)).toBe(true)
    expect(isContributeToken('x')).toBe(false)
  })
})
