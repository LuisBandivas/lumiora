// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContributionError, deleteContribution, fetchContributionInfo, fetchOwnPhoto, uploadContribution } from './participantApi'

const session = vi.hoisted(() => ({ current: { access_token: 'jwt-123' } as { access_token: string } | null }))
vi.mock('../auth/supabaseClient', () => ({
  supabase: { auth: { getSession: () => Promise.resolve({ data: { session: session.current } }) } },
}))
vi.mock('../gallery/galleryApi', () => ({ makeThumbnail: vi.fn().mockResolvedValue(new Blob(['thumb'], { type: 'image/png' })) }))

const TOKEN = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b'
const respond = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
const fetchMock = vi.fn()
const lastCall = () => fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit]

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_SUPABASE_URL', 'https://api.test')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'pub-key')
  session.current = { access_token: 'jwt-123' }
})

describe('fetchContributionInfo', () => {
  it('asks the function about this link and sends the session when there is one', async () => {
    fetchMock.mockReturnValue(respond({ event_name: 'Smith Wedding', state: 'open' }))
    expect((await fetchContributionInfo(TOKEN)).event_name).toBe('Smith Wedding')
    const [url, init] = lastCall()
    expect(url).toBe(`https://api.test/functions/v1/event-contribution?token=${TOKEN}`)
    expect(init.headers).toMatchObject({ apikey: 'pub-key', Authorization: 'Bearer jwt-123' })
    expect(init.cache).toBe('no-store')
  })

  it('works without a session, sending no Authorization header', async () => {
    session.current = null
    fetchMock.mockReturnValue(respond({ event_name: 'x', state: 'open' }))
    await fetchContributionInfo(TOKEN)
    expect(lastCall()[1].headers).not.toHaveProperty('Authorization')
  })

  it('turns a refusal into an error with its status and code', async () => {
    fetchMock.mockReturnValue(respond({ error: 'This link is not valid' }, 404))
    await expect(fetchContributionInfo(TOKEN)).rejects.toMatchObject({ name: 'ContributionError', status: 404, message: 'This link is not valid' })
  })

  it('reports a network failure plainly, as its own kind of error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const error = await fetchContributionInfo(TOKEN).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(ContributionError)
    expect(error).toMatchObject({ code: 'network', status: 0 })
  })
})

describe('uploadContribution', () => {
  it('sends the photo, its preview and the details as one form', async () => {
    fetchMock.mockReturnValue(respond({ id: 'p1', review_status: 'pending' }, 201))
    const png = new Blob(['png-bytes'], { type: 'image/png' })
    const result = await uploadContribution(TOKEN, png, `  ${'x'.repeat(100)}  `, 'tpl-1')
    expect(result).toEqual({ id: 'p1', review_status: 'pending' })
    const [url, init] = lastCall()
    expect(url).toBe('https://api.test/functions/v1/event-contribution')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer jwt-123' })
    const form = init.body as FormData
    expect(form.get('token')).toBe(TOKEN)
    expect(form.get('template_id')).toBe('tpl-1')
    expect((form.get('title') as string).length).toBe(80)
    expect((form.get('png') as File).size).toBe(9)
    expect((form.get('thumbnail') as File).size).toBe(5)
  })

  it('surfaces the specific reason a photo was refused', async () => {
    fetchMock.mockReturnValue(respond({ error: 'You have added the most photos allowed for this event', code: 'ED005' }, 409))
    await expect(uploadContribution(TOKEN, new Blob(['x']), 't', 'tpl')).rejects.toMatchObject({ status: 409, code: 'ED005' })
  })

  it('uses one generic message when the reply is not readable', async () => {
    fetchMock.mockReturnValue(Promise.resolve(new Response('<html>bad gateway</html>', { status: 502 })))
    await expect(uploadContribution(TOKEN, new Blob(['x']), 't', 'tpl')).rejects.toMatchObject({ status: 502, message: 'Something went wrong. Please try again.' })
  })
})

describe('deleting and reading own photos', () => {
  it('asks the function to delete one photo by id', async () => {
    fetchMock.mockReturnValue(respond({ deleted: true }))
    await deleteContribution(TOKEN, 'p1')
    const [url, init] = lastCall()
    expect(url).toBe(`https://api.test/functions/v1/event-contribution?token=${TOKEN}&image=p1`)
    expect(init.method).toBe('DELETE')
  })

  it('reports that the host has not allowed deleting', async () => {
    fetchMock.mockReturnValue(respond({ error: 'no', code: 'ED010' }, 403))
    await expect(deleteContribution(TOKEN, 'p1')).rejects.toMatchObject({ status: 403, code: 'ED010' })
  })

  it('fetches a preview as a blob with the session attached', async () => {
    fetchMock.mockReturnValue(Promise.resolve(new Response('img', { status: 200, headers: { 'Content-Type': 'image/png' } })))
    expect((await fetchOwnPhoto(TOKEN, 'p1')).size).toBe(3)
    const [url, init] = lastCall()
    expect(url).toBe(`https://api.test/functions/v1/event-contribution?token=${TOKEN}&image=p1&size=thumb`)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer jwt-123' })
  })
})
