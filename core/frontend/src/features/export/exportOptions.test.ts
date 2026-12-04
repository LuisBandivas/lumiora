import { describe, expect, it } from 'vitest'
import { MAX_EXPORT_PIXELS, defaultExportOptions, describeExport, exportDimensions, exportFilename, optionsKey } from './exportOptions'

describe('exportDimensions', () => {
  it('keeps the ratified standard size: 1200 px wide, height from the template', () => {
    const d = exportDimensions(0.9, defaultExportOptions)
    expect(d).toMatchObject({ width: 1200, height: 1333, capped: false })
    expect(d.placement).toEqual({ x: 0, y: 0, width: 1200, height: 1333 })
  })

  it('doubles the width for large', () => {
    expect(exportDimensions(1, { size: 'large' })).toMatchObject({ width: 2400, height: 2400, capped: false })
  })

  it('reduces large for a very tall template so a phone canvas can still draw it', () => {
    const tall = exportDimensions(0.25, { size: 'large' })
    expect(tall.capped).toBe(true)
    expect(tall.width * tall.height).toBeLessThanOrEqual(MAX_EXPORT_PIXELS)
    expect(tall.width).toBeGreaterThan(1200)
    expect(Math.abs(tall.width / tall.height - 0.25)).toBeLessThan(0.002)
  })

  it('makes print sheets at 300 dpi', () => {
    expect(exportDimensions(1, { size: 'print-4x6' })).toMatchObject({ width: 1200, height: 1800 })
    expect(exportDimensions(1, { size: 'print-2x6' })).toMatchObject({ width: 600, height: 1800 })
  })

  it('fits a square composition inside the sheet, centred, without cropping or stretching', () => {
    const { placement } = exportDimensions(1, { size: 'print-4x6' })
    expect(placement).toEqual({ x: 0, y: 300, width: 1200, height: 1200 })
  })

  it('fits a tall strip inside a 4×6 sheet, centred left and right', () => {
    const { placement } = exportDimensions(0.3, { size: 'print-4x6' })
    expect(placement.height).toBe(1800)
    expect(placement.width).toBe(540)
    expect(placement.x).toBe(330)
    expect(placement.y).toBe(0)
  })

  it('fits a composition with the same shape as the sheet exactly', () => {
    const { placement } = exportDimensions(1 / 3, { size: 'print-2x6' })
    expect(placement).toEqual({ x: 0, y: 0, width: 600, height: 1800 })
  })

  it('never lets the composition spill outside the sheet', () => {
    for (const aspect of [0.2, 0.3, 0.5, 0.75, 1, 1.5, 2]) {
      for (const size of ['print-4x6', 'print-2x6'] as const) {
        const { width, height, placement: p } = exportDimensions(aspect, { size })
        expect(p.x).toBeGreaterThanOrEqual(0)
        expect(p.y).toBeGreaterThanOrEqual(0)
        expect(p.x + p.width).toBeLessThanOrEqual(width)
        expect(p.y + p.height).toBeLessThanOrEqual(height)
      }
    }
  })
})

describe('exportFilename and describeExport', () => {
  it('keeps the ratified name for the default and adds a suffix for each change', () => {
    expect(exportFilename('4-cut', defaultExportOptions)).toBe('ephemora-4-cut.png')
    expect(exportFilename('4-cut', { size: 'large', transparent: false })).toBe('ephemora-4-cut-2x.png')
    expect(exportFilename('4-cut', { size: 'print-4x6', transparent: false })).toBe('ephemora-4-cut-4x6.png')
    expect(exportFilename('4-cut', { size: 'print-2x6', transparent: true })).toBe('ephemora-4-cut-2x6-transparent.png')
  })

  it('describes what will be made', () => {
    const options = { size: 'print-4x6' as const, transparent: true }
    expect(describeExport(exportDimensions(1, options), options)).toBe('PNG · 1200 × 1800 px · 4×6 in at 300 dpi · transparent background')
    expect(describeExport(exportDimensions(1, defaultExportOptions), defaultExportOptions)).toBe('PNG · 1200 × 1200 px')
  })

  it('gives different options different keys', () => {
    expect(optionsKey({ size: 'large', transparent: false })).not.toBe(optionsKey({ size: 'large', transparent: true }))
    expect(optionsKey({ size: 'large', transparent: false })).not.toBe(optionsKey({ size: 'standard', transparent: false }))
  })
})
