import { describe, expect, it } from 'vitest'
import { findTemplate, type Template } from './catalog'
import { compositionGeometry } from './layout'
import { canRotate, orientationOf, shapeTemplate } from './shape'

const get = (id: string) => findTemplate(id) as Template

/** Cell size in pixels when the composition is drawn at the given width. */
const cell = (template: Template, width: number) => {
  const g = compositionGeometry(template, width, width / template.aspect)
  return { width: g.cellWidth, height: g.cellHeight, padding: g.padding }
}

describe('shapeTemplate', () => {
  it('leaves a template untouched with no choice', () => {
    const strip = get('3-cut')
    expect(shapeTemplate(strip, {})).toBe(strip)
    expect(shapeTemplate(strip, { rotated: false, frameStyleId: 'bare' })).toBe(strip)
  })

  it('turns a vertical strip into a row, keeping the photo shape and margins', () => {
    const strip = get('3-cut')
    const turned = shapeTemplate(strip, { rotated: true })
    expect(orientationOf(strip.aspect)).toBe('vertical')
    expect(orientationOf(turned.aspect)).toBe('horizontal')
    expect(turned.columns).toBe(3)
    expect(turned.id).toBe(strip.id)
    // Same physical cell and padding: draw the original 300 px wide, and the turned one at its own matching width.
    const before = cell(strip, 300)
    const scale = 300 / 100
    const turnedWidth = (100 / turned.layout.padding) * strip.layout.padding * scale
    const after = cell(turned, turnedWidth)
    expect(after.width).toBeCloseTo(before.width)
    expect(after.height).toBeCloseTo(before.height)
    expect(after.padding).toBeCloseTo(before.padding)
  })

  it('turns a single photo by swapping its cell shape', () => {
    const portrait = get('portrait')
    const turned = shapeTemplate(portrait, { rotated: true })
    expect(turned.cellRatio).toBeCloseTo(1 / portrait.cellRatio)
    expect(turned.aspect).toBeGreaterThan(portrait.aspect)
  })

  it('knows when turning would change nothing', () => {
    expect(canRotate(get('square'))).toBe(false)
    expect(canRotate(get('sky-quad'))).toBe(false)
    expect(canRotate(get('3-cut'))).toBe(true)
    expect(canRotate(get('portrait'))).toBe(true)
  })

  it('turns a grid with a partial last row', () => {
    const jumbo = get('jumbo-strip')
    expect(shapeTemplate(jumbo, { rotated: true }).columns).toBe(5)
    const sheet = get('contact-sheet')
    expect(shapeTemplate(sheet, { rotated: true }).columns).toBe(2)
  })
})
