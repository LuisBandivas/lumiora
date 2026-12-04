import { describe, expect, it, vi } from 'vitest'
import { createAuthFetch, type RefreshResult } from './authFetch'

const url = 'https://api.test/rest/v1/creations'
const authed = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

function setup(options: { responses: number[]; token?: string | null; refresh?: RefreshResult }) {
  const queue = [...options.responses]
  const baseFetch = vi.fn(() => Promise.resolve(new Response(null, { status: queue.shift() ?? 200 })))
  const refresh = vi.fn(() => Promise.resolve(options.refresh ?? ({ status: 'ok', token: 'new' } as RefreshResult)))
  const onExpired = vi.fn()
  const currentToken = vi.fn(() => Promise.resolve(options.token === undefined ? 'old' : options.token))
  const fetcher = createAuthFetch({ baseFetch: baseFetch as unknown as typeof fetch, currentToken, refresh, onExpired })
  return { fetcher, baseFetch, refresh, onExpired }
}

const retryHeaders = (baseFetch: ReturnType<typeof setup>['baseFetch']) =>
  new Headers((baseFetch.mock.calls[1] as unknown as [string, RequestInit])[1].headers)

describe('createAuthFetch', () => {
  it('leaves successful and non-401 responses alone', async () => {
    const { fetcher, refresh, onExpired } = setup({ responses: [200] })
    expect((await fetcher(url, authed('old'))).status).toBe(200)
    const other = setup({ responses: [403] })
    expect((await other.fetcher(url, authed('old'))).status).toBe(403)
    expect(refresh).not.toHaveBeenCalled()
    expect(onExpired).not.toHaveBeenCalled()
  })

  it('never recurses into sign-in and refresh calls', async () => {
    const { fetcher, refresh } = setup({ responses: [401] })
    expect((await fetcher('https://api.test/auth/v1/token?grant_type=refresh_token', authed('old'))).status).toBe(401)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('treats a 401 with nobody signed in as an ordinary failure', async () => {
    const { fetcher, refresh, onExpired } = setup({ responses: [401], token: null })
    expect((await fetcher(url)).status).toBe(401)
    expect(refresh).not.toHaveBeenCalled()
    expect(onExpired).not.toHaveBeenCalled()
  })

  it('refreshes once and retries with the new token', async () => {
    const { fetcher, baseFetch, refresh, onExpired } = setup({ responses: [401, 200] })
    const response = await fetcher(url, { method: 'GET', ...authed('old') })
    expect(response.status).toBe(200)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(baseFetch).toHaveBeenCalledTimes(2)
    expect(retryHeaders(baseFetch).get('Authorization')).toBe('Bearer new')
    expect(onExpired).not.toHaveBeenCalled()
  })

  it('reuses a token another request already refreshed instead of refreshing again', async () => {
    const { fetcher, baseFetch, refresh } = setup({ responses: [401, 200], token: 'newer' })
    expect((await fetcher(url, authed('old'))).status).toBe(200)
    expect(refresh).not.toHaveBeenCalled()
    expect(retryHeaders(baseFetch).get('Authorization')).toBe('Bearer newer')
  })

  it('reports the session as expired when it cannot be refreshed', async () => {
    const { fetcher, baseFetch, onExpired } = setup({ responses: [401], refresh: { status: 'expired' } })
    expect((await fetcher(url, authed('old'))).status).toBe(401)
    expect(onExpired).toHaveBeenCalledTimes(1)
    expect(baseFetch).toHaveBeenCalledTimes(1)
  })

  it('does not sign anyone out just because the network is down', async () => {
    const { fetcher, onExpired } = setup({ responses: [401], refresh: { status: 'offline' } })
    expect((await fetcher(url, authed('old'))).status).toBe(401)
    expect(onExpired).not.toHaveBeenCalled()
  })

  it('reports expiry when the retry is rejected too', async () => {
    const { fetcher, onExpired } = setup({ responses: [401, 401] })
    expect((await fetcher(url, authed('old'))).status).toBe(401)
    expect(onExpired).toHaveBeenCalledTimes(1)
  })

  it('does not retry a streamed body, which can only be sent once', async () => {
    const { fetcher, baseFetch, onExpired } = setup({ responses: [401] })
    const body = new ReadableStream()
    expect((await fetcher(url, { method: 'POST', body, ...authed('old') })).status).toBe(401)
    expect(baseFetch).toHaveBeenCalledTimes(1)
    expect(onExpired).not.toHaveBeenCalled()
  })
})
