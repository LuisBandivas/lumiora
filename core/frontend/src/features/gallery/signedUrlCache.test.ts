import { describe, expect, it, vi } from 'vitest'
import { createSignedUrlCache } from './signedUrlCache'

const signer = () => vi.fn(async (paths: string[]) => new Map(paths.map((path) => [path, `https://signed/${path}`])))

describe('signed URL cache', () => {
  it('signs every missing path in one batch and reuses cached URLs', async () => {
    const sign = signer()
    const cache = createSignedUrlCache(sign, 3_600_000)
    const first = await cache.resolve(['a', 'b', 'a'])
    expect(first.get('b')).toBe('https://signed/b')
    expect(sign).toHaveBeenCalledTimes(1)
    expect(sign).toHaveBeenLastCalledWith(['a', 'b'])
    await cache.resolve(['a', 'b', 'c'])
    expect(sign).toHaveBeenCalledTimes(2)
    expect(sign).toHaveBeenLastCalledWith(['c'])
  })

  it('re-signs entries that are close to expiring', async () => {
    let clock = 0
    const sign = signer()
    const cache = createSignedUrlCache(sign, 200_000, () => clock)
    await cache.resolve(['a'])
    clock = 50_000
    await cache.resolve(['a'])
    expect(sign).toHaveBeenCalledTimes(1)
    clock = 150_000
    await cache.resolve(['a'])
    expect(sign).toHaveBeenCalledTimes(2)
  })

  it('shares an in-flight request between concurrent callers', async () => {
    const sign = signer()
    const cache = createSignedUrlCache(sign, 3_600_000)
    const [one, two] = await Promise.all([cache.resolve(['a']), cache.resolve(['a'])])
    expect(one.get('a')).toBe(two.get('a'))
    expect(sign).toHaveBeenCalledTimes(1)
  })

  it('returns what it could sign when the batch fails', async () => {
    const cache = createSignedUrlCache(async () => { throw new Error('boom') }, 3_600_000)
    expect((await cache.resolve(['a'])).size).toBe(0)
  })
})
