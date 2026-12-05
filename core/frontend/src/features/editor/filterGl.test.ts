import { describe, expect, it } from 'vitest'
import { compileFilter } from './filterPixels'
import { MAX_GL_STEPS, packSteps, type PackedSteps } from './filterGl'
import { filterPresets } from './presets'

/**
 * The GLSL cannot run in unit tests, so this repeats the shader's maths in JavaScript on the packed arrays. That checks
 * the packing (the matrix transpose, the step kinds, the per-step clamp) against the CPU engine; the shader itself is
 * checked in a real browser against the browser's own filter (see docs/CODING.md).
 */
function shade(packed: PackedSteps, [r, g, b, a]: [number, number, number, number]) {
  let rgb = [r / 255, g / 255, b / 255]
  let alpha = a / 255
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  for (let i = 0; i < packed.count; i++) {
    const kind = packed.kinds[i]
    if (kind === 0) {
      rgb = rgb.map((c) => clamp(c * packed.linear[i * 2] + packed.linear[i * 2 + 1]))
    } else if (kind === 1) {
      const m = packed.matrices.subarray(i * 9, i * 9 + 9) // column-major, like GLSL
      rgb = [0, 1, 2].map((row) => clamp(m[row] * rgb[0] + m[3 + row] * rgb[1] + m[6 + row] * rgb[2]))
    } else {
      alpha = clamp(alpha * packed.linear[i * 2])
    }
  }
  return [...rgb.map((c) => Math.round(c * 255)), Math.round(alpha * 255)]
}

const cpu = (css: string, pixel: [number, number, number, number]) => {
  const data = new Uint8ClampedArray(pixel)
  compileFilter(css)(data)
  return Array.from(data)
}

describe('packSteps', () => {
  it('packs nothing for "none"', () => {
    expect(packSteps('none')?.count).toBe(0)
  })

  it('gives the shader the same result as the CPU engine for every look, across a spread of colours', () => {
    const samples: [number, number, number, number][] = [
      [0, 0, 0, 255], [255, 255, 255, 255], [201, 137, 126, 255], [30, 140, 220, 255], [250, 20, 20, 255],
      [20, 250, 20, 255], [20, 20, 250, 255], [128, 128, 128, 255], [240, 220, 60, 255], [90, 30, 160, 255],
    ]
    for (const preset of filterPresets) {
      const packed = packSteps(preset.css)!
      expect(packed, preset.id).not.toBeNull()
      for (const sample of samples) {
        const gpu = shade(packed, sample)
        const reference = cpu(preset.css, sample)
        // Within a few levels: the CPU engine rounds to whole numbers between steps and the shader keeps decimals, which
        // adds up to at most a few levels over a five-step recipe. A packing mistake would be off by dozens.
        gpu.forEach((value, channel) => expect(Math.abs(value - reference[channel]), `${preset.id} ${sample} channel ${channel}`).toBeLessThanOrEqual(4))
      }
    }
  })

  it('keeps the colour matrix in column-major order, so a matrix that is not symmetric is not transposed by mistake', () => {
    // sepia(1) is not symmetric: red in -> the first column of the matrix.
    const packed = packSteps('sepia(1)')!
    const [r, g, b] = shade(packed, [255, 0, 0, 255])
    expect([r, g, b]).toEqual([Math.round(0.393 * 255), Math.round(0.349 * 255), Math.round(0.272 * 255)])
  })

  it('carries opacity through to alpha only', () => {
    expect(shade(packSteps('opacity(0.5)')!, [10, 20, 30, 200])).toEqual([10, 20, 30, 100])
  })

  it('declines a recipe with more steps than the shader holds, so the CPU engine handles it', () => {
    expect(packSteps(Array.from({ length: MAX_GL_STEPS + 1 }, () => 'sepia(0.1)').join(' '))).toBeNull()
  })

  it('pads unused steps so the arrays are always the same size', () => {
    const packed = packSteps('sepia(0.3)')!
    expect(packed.kinds).toHaveLength(MAX_GL_STEPS)
    expect(packed.matrices).toHaveLength(MAX_GL_STEPS * 9)
    expect(packed.linear).toHaveLength(MAX_GL_STEPS * 2)
  })
})
