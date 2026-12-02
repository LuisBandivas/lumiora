import { describe, expect, it } from 'vitest'
import { contrastRatio, normalizeAccent, readableTextOn, validateLogoFile, WELCOME_MAX } from './brandingLogic'

describe('normalizeAccent', () => {
  it('lower-cases a full hex colour and trims it', () => {
    expect(normalizeAccent('  #A26F65 ')).toBe('#a26f65')
  })
  it('treats an empty value as clearing the colour', () => {
    expect(normalizeAccent('   ')).toBeNull()
  })
  it.each(['red', '#fff', '#12345g', 'a26f65', 'url(javascript:1)', '#a26f6500'])('rejects %s', (value) => {
    expect(normalizeAccent(value)).toBe('invalid')
  })
})

describe('contrast', () => {
  it('is 21 for black on white and 1 for the same colour', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 5)
  })
  it('picks black text on light colours and white text on dark ones', () => {
    expect(readableTextOn('#ffffff')).toBe('#000000')
    expect(readableTextOn('#f5e6c8')).toBe('#000000')
    expect(readableTextOn('#102a43')).toBe('#ffffff')
  })
  it('always gives the chosen text at least 4.5:1 on any accent', () => {
    for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) {
      const accent = `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`
      expect(contrastRatio(accent, readableTextOn(accent))).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('validateLogoFile', () => {
  const file = (type: string, size: number) => ({ type, size }) as File
  it('accepts PNG, JPEG and WebP up to 1 MB', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) expect(validateLogoFile(file(type, 1_048_576))).toBeNull()
  })
  it('refuses SVG and other types', () => {
    expect(validateLogoFile(file('image/svg+xml', 100))).toMatch(/PNG, JPEG or WebP/)
    expect(validateLogoFile(file('application/pdf', 100))).toMatch(/PNG, JPEG or WebP/)
  })
  it('refuses files over 1 MB', () => {
    expect(validateLogoFile(file('image/png', 1_048_577))).toMatch(/1 MB/)
  })
})

it('allows a welcome message of 200 characters', () => {
  expect(WELCOME_MAX).toBe(200)
})
