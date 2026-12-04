import { describe, expect, it } from 'vitest'
import { findTemplate } from '../templates/catalog'
import { drawCompositionFrame } from './drawCompositionFrame'
import { defaultEdits } from './useEditSettings'

/** A stand-in for a canvas context that records which methods were called and with what. */
function recordingContext() {
  const calls: Record<string, unknown[][]> = {}
  const state: Record<string, unknown> = {}
  const context = new Proxy({} as Record<string, unknown>, {
    get: (_target, name: string) => {
      if (name in state) return state[name]
      return (...args: unknown[]) => { (calls[name] ??= []).push(args) }
    },
    set: (_target, name: string, value) => { state[name] = value; return true },
  })
  return { context: context as unknown as CanvasRenderingContext2D, calls }
}

const template = () => {
  const found = findTemplate('2-cut')
  if (!found) throw new Error('missing template')
  return found
}

describe('drawCompositionFrame background', () => {
  it('paints the frame colour over the whole image by default', () => {
    const { context, calls } = recordingContext()
    drawCompositionFrame(context, template(), [null, null], defaultEdits, 600, 1800)
    expect(calls.fillRect?.[0]).toEqual([0, 0, 600, 1800])
  })

  it('leaves the frame colour out when the export is transparent', () => {
    const { context, calls } = recordingContext()
    drawCompositionFrame(context, template(), [null, null], defaultEdits, 600, 1800, [], new Map(), { transparent: true })
    const wholeImage = (calls.fillRect ?? []).some((args) => args[0] === 0 && args[1] === 0 && args[2] === 600 && args[3] === 1800)
    expect(wholeImage).toBe(false)
  })

  it('still draws the empty photo slots when transparent, so the layout is visible', () => {
    const { context, calls } = recordingContext()
    drawCompositionFrame(context, template(), [null, null], defaultEdits, 600, 1800, [], new Map(), { transparent: true })
    expect(calls.fillRect?.length).toBe(2)
  })

  it('does not draw a custom background image when transparent', () => {
    const image = { naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement
    const edits = { ...defaultEdits, backgroundUrl: 'blob:bg' }
    const solid = recordingContext()
    drawCompositionFrame(solid.context, template(), [], edits, 600, 1800, [], new Map([['blob:bg', image]]))
    expect(solid.calls.drawImage?.length).toBe(1)
    const see = recordingContext()
    drawCompositionFrame(see.context, template(), [], edits, 600, 1800, [], new Map([['blob:bg', image]]), { transparent: true })
    expect(see.calls.drawImage).toBeUndefined()
  })
})
