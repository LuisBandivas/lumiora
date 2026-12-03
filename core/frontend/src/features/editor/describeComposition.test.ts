import { describe, expect, it } from 'vitest'
import { describeComposition } from './describeComposition'
import { createSticker } from './overlays'

const base = { templateName: '4-cut strip', photoCount: 4, filterLabel: 'Original', frameLabel: 'Cream', caption: '', overlays: [] }

describe('describeComposition', () => {
  it('names the layout, photo count, filter and frame', () => {
    expect(describeComposition(base)).toBe('4-cut strip, 4 photos, Original filter, Cream frame.')
  })

  it('uses the singular for one photo', () => {
    expect(describeComposition({ ...base, photoCount: 1 })).toContain('1 photo,')
  })

  it('adds the caption when there is one', () => {
    expect(describeComposition({ ...base, caption: 'Summer 2026' })).toContain('Caption: Summer 2026.')
  })

  it('reads out the text and stickers a person added', () => {
    const text = { ...createSticker('heart', 0), kind: 'text' as const, text: 'Hello', fontId: 'inter' }
    const sticker = createSticker('heart', 1)
    const result = describeComposition({ ...base, overlays: [text, sticker] })
    expect(result).toContain('Added: text “Hello”, heart sticker.')
  })
})
