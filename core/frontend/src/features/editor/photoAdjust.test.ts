import { describe, expect, it } from 'vitest'
import { adjustStyle, align, cropFor, isNeutral, normalizeAdjust, panBy } from './photoAdjust'

describe('photo adjust', () => {
  it('crops the centre of the photo when nothing is adjusted, like object-fit: cover', () => {
    expect(cropFor(400, 200, 100, 100)).toEqual({ x: 100, y: 0, width: 200, height: 200 })
  })

  it('shows the left edge at x = -1 and the right edge at x = 1', () => {
    expect(cropFor(400, 200, 100, 100, { zoom: 1, x: -1, y: 0 }).x).toBe(0)
    expect(cropFor(400, 200, 100, 100, { zoom: 1, x: 1, y: 0 }).x).toBe(200)
  })

  it('zooms by showing a smaller part of the photo', () => {
    const crop = cropFor(400, 200, 100, 100, { zoom: 2, x: 0, y: 0 })
    expect(crop).toEqual({ x: 150, y: 50, width: 100, height: 100 })
  })

  it('gives the preview the same visible window as the export', () => {
    // CSS: the cover window starts at p * (source - cover) and scaling by z about p keeps p fixed, so the window
    // starts at p * (source - cover / z). The canvas crop must start at the same place.
    const adjust = { zoom: 1.6, x: 0.4, y: -0.3 }
    const style = adjustStyle(adjust)
    const [px] = style.objectPosition.split(' ').map((value) => parseFloat(value) / 100)
    const cover = 200 // a 400 x 200 photo in a square cell shows 200 source pixels across
    const crop = cropFor(400, 200, 100, 100, adjust)
    expect(crop.x).toBeCloseTo(px * (400 - cover / adjust.zoom))
    expect(style.transform).toBe('scale(1.6)')
  })

  it('moves the photo with the pointer and stops at the edges', () => {
    const cell = { width: 100, height: 100 }
    const source = { width: 400, height: 200 } // shown 200 x 100: 100 px of overflow across, none down
    expect(panBy(null, 25, 0, cell, source)).toEqual({ zoom: 1, x: -0.5, y: 0 })
    expect(panBy(null, 0, 40, cell, source).y).toBe(0)
    expect(panBy(null, -500, 0, cell, source).x).toBe(1)
  })

  it('aligns to an edge or the centre without changing the zoom', () => {
    expect(align({ zoom: 2, x: 0.3, y: 0.3 }, 'left')).toEqual({ zoom: 2, x: -1, y: 0.3 })
    expect(align({ zoom: 2, x: 0.3, y: 0.3 }, 'bottom')).toEqual({ zoom: 2, x: 0.3, y: 1 })
    expect(align({ zoom: 2, x: 0.3, y: 0.3 }, 'middle')).toEqual({ zoom: 2, x: 0.3, y: 0 })
  })

  it('cleans values from older or damaged saves', () => {
    expect(normalizeAdjust({ zoom: 99, x: Number.NaN, y: -5 })).toEqual({ zoom: 4, x: 0, y: -1 })
    expect(isNeutral(undefined)).toBe(true)
    expect(isNeutral({ zoom: 1.2, x: 0, y: 0 })).toBe(false)
  })
})
