import { afterEach, describe, expect, it, vi } from 'vitest'
import { canCopyImage, canShareImage, copyImage, shareImage } from './shareImage'

const file = new File(['x'], 'a.png', { type: 'image/png' })

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubNavigator(value: Record<string, unknown>) {
  vi.stubGlobal('navigator', value)
}

describe('sharing an image', () => {
  it('is unavailable where the browser cannot share files', () => {
    stubNavigator({})
    expect(canShareImage(file)).toBe(false)
    stubNavigator({ share: vi.fn() })
    expect(canShareImage(file)).toBe(false)
    stubNavigator({ share: vi.fn(), canShare: () => false })
    expect(canShareImage(file)).toBe(false)
  })

  it('is available when the browser says it can share this file', () => {
    stubNavigator({ share: vi.fn(), canShare: () => true })
    expect(canShareImage(file)).toBe(true)
  })

  it('shares the file with a title', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    stubNavigator({ share })
    expect(await shareImage(file, 'My photos')).toBe('done')
    expect(share).toHaveBeenCalledWith({ files: [file], title: 'My photos' })
  })

  it('treats closing the share sheet as a cancel, not a failure', async () => {
    stubNavigator({ share: vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError')) })
    expect(await shareImage(file, 'x')).toBe('cancelled')
  })

  it('reports a real share failure', async () => {
    stubNavigator({ share: vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError')) })
    expect(await shareImage(file, 'x')).toBe('failed')
  })
})

describe('copying an image', () => {
  it('is unavailable without clipboard image support', () => {
    stubNavigator({})
    expect(canCopyImage()).toBe(false)
  })

  it('writes the image as its own type and reports success', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    const items: Record<string, Blob>[] = []
    vi.stubGlobal('ClipboardItem', class { constructor(data: Record<string, Blob>) { items.push(data) } })
    stubNavigator({ clipboard: { write } })
    expect(canCopyImage()).toBe(true)
    const blob = new Blob(['x'], { type: 'image/png' })
    expect(await copyImage(blob)).toBe('done')
    expect(write).toHaveBeenCalledTimes(1)
    expect(items[0]['image/png']).toBe(blob)
  })

  it('reports a clipboard that refuses the write', async () => {
    vi.stubGlobal('ClipboardItem', class { constructor(data: unknown) { void data } })
    stubNavigator({ clipboard: { write: vi.fn().mockRejectedValue(new Error('denied')) } })
    expect(await copyImage(new Blob(['x'], { type: 'image/png' }))).toBe('failed')
  })
})
