import { describe, expect, it } from 'vitest'
import { findFont, fontFamilyFor, fontIdsIn, fontPresets, fontStylesheetUrl } from './fonts'

describe('font catalogue', () => {
  it('has a lot of choices with unique ids, and keeps the four original ids', () => {
    const ids = fontPresets.map((font) => font.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(fontPresets.length).toBeGreaterThan(50)
    expect(ids).toEqual(expect.arrayContaining(['default', 'cormorant', 'sans', 'handwriting']))
  })

  it('asks Google Fonts for every weight a family has', () => {
    expect(fontStylesheetUrl(findFont('playfair-display')!)).toBe('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&display=swap')
    expect(fontStylesheetUrl(findFont('great-vibes')!)).toBe('https://fonts.googleapis.com/css2?family=Great+Vibes:wght@400&display=swap')
    expect(fontStylesheetUrl(findFont('cormorant')!)).toBeNull()
  })

  it('falls back to the original font for an unknown id', () => {
    expect(fontFamilyFor('no-such-font')).toBe(fontPresets[0].css)
    expect(fontFamilyFor('lora')).toBe('"Lora", Georgia, serif')
  })

  it('lists each font the caption and text items use once', () => {
    const overlays = [
      { kind: 'text', fontId: 'lora' },
      { kind: 'text', fontId: 'lora' },
      { kind: 'sticker' },
    ] as never
    expect(fontIdsIn({ captionFontId: 'great-vibes', overlays })).toEqual(['great-vibes', 'lora'])
  })
})
