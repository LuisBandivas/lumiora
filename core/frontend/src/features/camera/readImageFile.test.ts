import { describe, expect, it } from 'vitest'
import { imageSizeWarning, LARGE_IMAGE_PIXELS } from './readImageFile'

describe('imageSizeWarning', () => {
  it('stays quiet for ordinary phone and camera photos', () => {
    expect(imageSizeWarning('a.jpg', 4032, 3024)).toBeUndefined() // 12 MP
    expect(imageSizeWarning('b.jpg', 5472, 3648)).toBeUndefined() // 20 MP
  })

  it('warns, naming the file and its size, for very large photos', () => {
    const message = imageSizeWarning('big.jpg', 8000, 6000)
    expect(message).toContain('big.jpg')
    expect(message).toContain('48 megapixels')
    expect(message).toContain('It was added')
  })

  it('draws the line at the documented threshold', () => {
    expect(imageSizeWarning('x.jpg', LARGE_IMAGE_PIXELS - 1, 1)).toBeUndefined()
    expect(imageSizeWarning('x.jpg', LARGE_IMAGE_PIXELS, 1)).toBeDefined()
  })
})
