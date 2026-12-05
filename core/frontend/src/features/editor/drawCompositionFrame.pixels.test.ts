// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { findTemplate } from '../templates/catalog'
import { drawCompositionFrame } from './drawCompositionFrame'
import { defaultEdits } from './useEditSettings'

const template = () => {
  const found = findTemplate('2-cut')
  if (!found) throw new Error('missing template')
  return found
}

/** A photo-like source of a known size. */
function photo(width = 400, height = 300) {
  const image = document.createElement('img')
  Object.defineProperty(image, 'naturalWidth', { value: width })
  Object.defineProperty(image, 'naturalHeight', { value: height })
  return image
}

/** A main canvas context that records what is drawn onto it, and the filter it was asked to use. */
function mainContext() {
  const filters: unknown[] = []
  const draws: unknown[][] = []
  let filter = 'none'
  const context = new Proxy({} as Record<string, unknown>, {
    get: (_t, name: string) => {
      if (name === 'filter') return filter
      return (...args: unknown[]) => { if (name === 'drawImage') draws.push(args) }
    },
    set: (_t, name: string, value) => { if (name === 'filter') { filter = String(value); filters.push(value) } return true },
  })
  return { context: context as unknown as CanvasRenderingContext2D, filters, draws }
}

/** A scratch canvas whose pixels start as a known colour, so the filtering can be seen. */
function scratchCanvas(start: [number, number, number, number]) {
  const size = { width: 0, height: 0 }
  const putImageData = vi.fn()
  const work = {
    setTransform: vi.fn(), clearRect: vi.fn(), translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn(), putImageData,
    getImageData: (_x: number, _y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4)
      for (let i = 0; i < data.length; i += 4) data.set(start, i)
      return { data, width: w, height: h }
    },
  }
  const canvas = { getContext: () => work } as unknown as HTMLCanvasElement
  const create = vi.fn((width: number, height: number) => { size.width = width; size.height = height; return canvas })
  return { create, work, putImageData, size, canvas }
}

describe('drawCompositionFrame with the pixel filter', () => {
  it('filters the photo\'s pixels itself and never asks the canvas to filter', () => {
    const { context, filters, draws } = mainContext()
    const scratch = scratchCanvas([201, 137, 126, 255])
    const edits = { ...defaultEdits, filterId: 'noir' }
    drawCompositionFrame(context, template(), [photo(), null], edits, 600, 1800, [], new Map(), { filterMode: 'pixels', createCanvas: scratch.create })

    // The filtered pixels went back into the scratch canvas and are grey (Noir).
    expect(scratch.putImageData).toHaveBeenCalledTimes(1)
    const [r, g, b, a] = (scratch.putImageData.mock.calls[0][0] as { data: Uint8ClampedArray }).data
    expect(Math.abs(r - g)).toBeLessThanOrEqual(2)
    expect(Math.abs(g - b)).toBeLessThanOrEqual(2)
    expect(a).toBe(255)
    // The scratch canvas, not the photo, was drawn onto the composition, at the photo's cell.
    expect(draws.some((args) => args[0] === scratch.canvas)).toBe(true)
    // The canvas's own filter was never switched on.
    expect(filters.every((value) => value === 'none')).toBe(true)
  })

  it('uses a scratch canvas the size of the photo\'s cell', () => {
    const { context } = mainContext()
    const scratch = scratchCanvas([10, 10, 10, 255])
    drawCompositionFrame(context, template(), [photo(), null], { ...defaultEdits, filterId: 'vintage' }, 600, 1800, [], new Map(), { filterMode: 'pixels', createCanvas: scratch.create })
    // 2-cut at 600 px wide: padding 5 % each side leaves 540 px for the photo.
    expect(scratch.size.width).toBe(540)
    expect(scratch.size.height).toBeGreaterThan(300)
  })

  it('draws a mirrored camera clip mirrored on the scratch canvas, not on the composition', () => {
    const { context } = mainContext()
    const scratch = scratchCanvas([10, 10, 10, 255])
    const video = document.createElement('video')
    Object.defineProperty(video, 'videoWidth', { value: 640 })
    Object.defineProperty(video, 'videoHeight', { value: 480 })
    drawCompositionFrame(context, template(), [video, null], { ...defaultEdits, filterId: 'noir' }, 600, 1800, ['user', null], new Map(), { filterMode: 'pixels', createCanvas: scratch.create })
    expect(scratch.work.scale).toHaveBeenCalledWith(-1, 1)
  })

  it('does no pixel work for the Original look, and none in native mode', () => {
    const original = scratchCanvas([10, 10, 10, 255])
    drawCompositionFrame(mainContext().context, template(), [photo(), null], defaultEdits, 600, 1800, [], new Map(), { filterMode: 'pixels', createCanvas: original.create })
    expect(original.create).not.toHaveBeenCalled()

    const native = scratchCanvas([10, 10, 10, 255])
    const { context, filters } = mainContext()
    drawCompositionFrame(context, template(), [photo(), null], { ...defaultEdits, filterId: 'noir' }, 600, 1800, [], new Map(), { filterMode: 'native', createCanvas: native.create })
    expect(native.create).not.toHaveBeenCalled()
    expect(filters).toContain('grayscale(1) contrast(1.4) brightness(0.95)')
  })
})
