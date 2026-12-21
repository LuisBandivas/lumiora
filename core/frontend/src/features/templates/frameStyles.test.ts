import { describe, expect, it } from 'vitest'
import { findTemplate, type Template } from './catalog'
import { findFrameStyle, frameStyles } from './frameStyles'
import { compositionGeometry } from './layout'
import { shapeTemplate } from './shape'
import { decorScene } from '../editor/frameDecor'
import { framePresets } from '../editor/presets'

const strip = findTemplate('3-cut') as Template

/** A canvas context that accepts every call and remembers the names of the ones made. */
function recordingContext() {
  const calls: string[] = []
  const context = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key in target) return target[key]
      if (key === 'measureText') return () => ({ width: 40 })
      return (...args: unknown[]) => {
        calls.push(String(key))
        void args
      }
    },
    set: (target, key, value) => {
      target[key] = value
      return true
    },
  })
  return { context: context as unknown as CanvasRenderingContext2D, calls }
}

describe('frame styles', () => {
  it('starts with Bare and Ephemora and has unique ids', () => {
    expect(frameStyles[0].id).toBe('bare')
    expect(frameStyles.map((s) => s.id)).toContain('ephemora')
    expect(new Set(frameStyles.map((s) => s.id)).size).toBe(frameStyles.length)
    expect(findFrameStyle('no-such-style').id).toBe('bare')
  })

  it('gives Ephemora a band above the photos for its wordmark and QR code', () => {
    const shaped = shapeTemplate(strip, { frameStyleId: 'ephemora' })
    const g = compositionGeometry(shaped, 600, 600 / shaped.aspect)
    expect(g.header).toBeGreaterThan(80)
    expect(g.gridTop).toBeCloseTo(g.padding + g.header)
    // Photos keep their shape when the style changes the margins.
    expect(g.cellWidth / g.cellHeight).toBeCloseTo(strip.cellRatio)
  })

  it('works on a turned template too', () => {
    const shaped = shapeTemplate(strip, { rotated: true, frameStyleId: 'film' })
    expect(shaped.aspect).toBeGreaterThan(1)
    expect(shaped.columns).toBe(3)
  })

  it.each(frameStyles.filter((s) => s.decorate).map((s) => s.id))('draws the %s marks without failing', (id) => {
    const shaped = shapeTemplate(strip, { frameStyleId: id })
    const { context, calls } = recordingContext()
    findFrameStyle(id).decorate!(context, decorScene(shaped, 600, 600 / shaped.aspect, framePresets[1], new Date(2026, 11, 21)))
    expect(calls.length).toBeGreaterThan(0)
  })

  it('puts the QR code on a light tile when the frame is dark', () => {
    const shaped = shapeTemplate(strip, { frameStyleId: 'ephemora' })
    const scene = decorScene(shaped, 600, 600 / shaped.aspect, framePresets.find((f) => f.id === 'black')!)
    const fills: string[] = []
    const { context } = recordingContext()
    const tracked = new Proxy(context as unknown as Record<string, unknown>, {
      get: (target, key) => (key === 'fillRect' ? () => fills.push(String(target.fillStyle)) : target[key as string]),
      set: (target, key, value) => {
        target[key as string] = value
        return true
      },
    })
    findFrameStyle('ephemora').decorate!(tracked as unknown as CanvasRenderingContext2D, scene)
    expect(fills[0]).toBe('#f6f6f4')
    expect(fills.at(-1)).toBe('#111114')
  })
})
