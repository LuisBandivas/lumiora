import { describe, expect, it } from 'vitest'
import { stickerPresets } from './overlays'
import { filterPresets, framePresets } from './presets'
import { templates } from '../templates/catalog'

describe('filter presets', () => {
  it('has unique ids and labels', () => {
    expect(new Set(filterPresets.map((f) => f.id)).size).toBe(filterPresets.length)
    expect(new Set(filterPresets.map((f) => f.label)).size).toBe(filterPresets.length)
  })

  it('offers at least ten looks beyond the original five', () => {
    expect(filterPresets.length).toBeGreaterThanOrEqual(15)
  })

  it('uses only filter functions that look the same at preview size and at export size', () => {
    // blur(), drop-shadow() and url() are measured in pixels or reference page elements, so the preview and the exported
    // PNG would differ. These functions are relative, so they do not.
    const allowed = new Set(['grayscale', 'sepia', 'contrast', 'brightness', 'saturate', 'hue-rotate', 'invert', 'opacity'])
    filterPresets.filter((f) => f.css !== 'none').forEach((f) => {
      const names = [...f.css.matchAll(/([a-z-]+)\(/g)].map((m) => m[1])
      expect(names.length, f.id).toBeGreaterThan(0)
      names.forEach((name) => expect(allowed.has(name), `${f.id} uses ${name}`).toBe(true))
    })
  })

  it('keeps every number in a recipe finite and sensible', () => {
    filterPresets.filter((f) => f.css !== 'none').forEach((f) => {
      ;[...f.css.matchAll(/\(([-\d.]+)(deg)?\)/g)].forEach((m) => {
        const value = Number(m[1])
        expect(Number.isFinite(value), f.id).toBe(true)
        if (!m[2]) expect(value, f.id).toBeLessThanOrEqual(3)
      })
    })
  })
})

describe('frame presets', () => {
  it('has unique ids, and a caption colour that contrasts with its background', () => {
    expect(new Set(framePresets.map((f) => f.id)).size).toBe(framePresets.length)
    const luminance = (hex: string) => {
      const channel = (i: number) => {
        const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)
    }
    framePresets.forEach((f) => {
      const [a, b] = [luminance(f.background), luminance(f.ink)].sort((x, y) => y - x)
      expect((a + 0.05) / (b + 0.05), `${f.id} caption contrast`).toBeGreaterThanOrEqual(4.5)
    })
  })
})

describe('sticker presets', () => {
  it('offers at least ten more than the original six', () => {
    expect(stickerPresets.length).toBeGreaterThanOrEqual(16)
  })

  it('has only well-formed single-colour paths in the 24 x 24 box', () => {
    stickerPresets.forEach((s) => {
      expect(s.label.length, s.id).toBeGreaterThan(0)
      expect(s.path, s.id).toMatch(/^M/)
      // Only path commands and numbers: no stray characters from a typo.
      expect(s.path, s.id).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/)
      // Absolute coordinates stay inside the box (with a little room).
      const absolute = s.path.replace(/[a-z][^A-Za-z]*/g, ' ')
      ;[...absolute.matchAll(/-?\d+(\.\d+)?/g)].forEach((m) => {
        expect(Number(m[0]), `${s.id} coordinate ${m[0]}`).toBeGreaterThanOrEqual(0)
        expect(Number(m[0]), `${s.id} coordinate ${m[0]}`).toBeLessThanOrEqual(24)
      })
    })
  })
})

describe('template catalog size', () => {
  it('has at least ten layouts beyond the original eighteen', () => {
    expect(templates.length).toBeGreaterThanOrEqual(28)
  })
})
