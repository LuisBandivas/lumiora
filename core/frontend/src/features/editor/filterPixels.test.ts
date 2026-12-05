import { describe, expect, it } from 'vitest'
import { SUPPORTED_FILTER_FUNCTIONS, compileFilter, parseFilter } from './filterPixels'
import { filterPresets } from './presets'

/** Filters one pixel and returns it as [r, g, b, a]. */
function run(css: string, pixel: [number, number, number, number]) {
  const data = new Uint8ClampedArray(pixel)
  compileFilter(css)(data)
  return Array.from(data)
}

const near = (actual: number[], expected: number[], tolerance = 1) =>
  actual.forEach((value, i) => expect(Math.abs(value - expected[i]), `channel ${i}: got ${actual} expected ${expected}`).toBeLessThanOrEqual(tolerance))

describe('parseFilter', () => {
  it('reads "none" and an empty recipe as no steps', () => {
    expect(parseFilter('none')).toEqual([])
    expect(parseFilter('  ')).toEqual([])
  })

  it('reads several functions in order, with numbers or percentages', () => {
    expect(parseFilter('sepia(0.2) contrast(110%) hue-rotate(-8deg)')).toHaveLength(3)
    near(run('brightness(50%)', [200, 100, 50, 255]), [100, 50, 25, 255])
  })

  it('refuses a function it does not know instead of saving an unfiltered picture', () => {
    expect(() => parseFilter('blur(4px)')).toThrow(/Unsupported filter function: blur/)
    expect(() => parseFilter('sepia(0.2) drop-shadow(1px 1px 1px red)')).toThrow(/Unsupported/)
  })

  it('refuses text it cannot read, and negative amounts', () => {
    expect(() => parseFilter('sepia(0.2) nonsense')).toThrow()
    expect(() => parseFilter('brightness(-1)')).toThrow()
    expect(() => parseFilter('contrast(abc)')).toThrow()
  })

  it('understands every angle unit', () => {
    const turn = run('hue-rotate(0.25turn)', [255, 0, 0, 255])
    near(run('hue-rotate(90deg)', [255, 0, 0, 255]), turn)
    near(run('hue-rotate(100grad)', [255, 0, 0, 255]), turn)
    near(run(`hue-rotate(${Math.PI / 2}rad)`, [255, 0, 0, 255]), turn)
  })
})

describe('compileFilter known values', () => {
  it('leaves pixels alone for none', () => {
    expect(run('none', [10, 20, 30, 200])).toEqual([10, 20, 30, 200])
  })

  it('grayscale(1) turns a colour into its luminance', () => {
    near(run('grayscale(1)', [255, 0, 0, 255]), [54, 54, 54, 255])
    const [r, g, b] = run('grayscale(1)', [30, 140, 220, 255])
    expect(r).toBe(g)
    expect(g).toBe(b)
  })

  it('grayscale(0) changes nothing and grayscale(0.5) lands halfway', () => {
    near(run('grayscale(0)', [30, 140, 220, 255]), [30, 140, 220, 255])
    near(run('grayscale(0.5)', [255, 0, 0, 255]), [(255 + 54) / 2, 27, 27, 255], 2)
  })

  it('applies brightness, contrast and invert', () => {
    near(run('brightness(0.5)', [200, 100, 50, 255]), [100, 50, 25, 255])
    near(run('contrast(2)', [128, 64, 255, 255]), [129, 1, 255, 255])
    near(run('invert(1)', [10, 20, 30, 255]), [245, 235, 225, 255])
  })

  it('applies sepia and clamps the result', () => {
    near(run('sepia(1)', [255, 255, 255, 255]), [255, 255, 239, 255])
  })

  it('treats saturate(0) like grayscale and hue-rotate(0) or a full turn as no change', () => {
    near(run('saturate(0)', [30, 140, 220, 255]), run('grayscale(1)', [30, 140, 220, 255]), 2)
    near(run('hue-rotate(0deg)', [30, 140, 220, 255]), [30, 140, 220, 255])
    near(run('hue-rotate(360deg)', [30, 140, 220, 255]), [30, 140, 220, 255])
  })

  it('halves the alpha for opacity(0.5) and keeps the colour', () => {
    near(run('opacity(0.5)', [10, 20, 30, 200]), [10, 20, 30, 100])
  })

  it('keeps the alpha of every other filter', () => {
    expect(run('sepia(0.4) contrast(1.2)', [100, 100, 100, 77])[3]).toBe(77)
  })
})

describe('compileFilter order and clamping', () => {
  it('clamps after every step, as browsers do, so the order of steps matters', () => {
    // 255 -> contrast(1.4) gives 1.2, clamped to 1.0 -> brightness(0.5) gives 0.5 (128). Without the clamp it would be 153.
    near(run('contrast(1.4) brightness(0.5)', [255, 255, 255, 255]), [128, 128, 128, 255])
    // The other way round: 255 -> brightness(0.5) gives 0.5 -> contrast(1.4) leaves 0.5 (128).
    near(run('brightness(0.5) contrast(1.4)', [255, 255, 255, 255]), [128, 128, 128, 255])
  })

  it('folds a run of per-channel steps into one table without changing the result', () => {
    // 200 -> brightness(0.5) 0.392 -> contrast(2) 0.284 -> 72.5
    near(run('brightness(0.5) contrast(2)', [200, 200, 200, 255]), [73, 73, 73, 255])
  })

  it('applies a matrix step between per-channel steps in order', () => {
    // contrast(2) pushes 200 to 1.07, clamped to 1.0; grayscale(1) keeps white; brightness(0.5) halves it.
    near(run('contrast(2) grayscale(1) brightness(0.5)', [200, 200, 200, 255]), [128, 128, 128, 255])
    // With a gentler contrast nothing clamps: 200 -> 0.926 (236) -> grey 236 -> 118.
    near(run('contrast(1.5) grayscale(1) brightness(0.5)', [200, 200, 200, 255]), [118, 118, 118, 255])
  })

  it('stays inside 0 to 255 for any recipe', () => {
    const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 128, 64, 200, 0])
    compileFilter('contrast(3) saturate(3) brightness(2) hue-rotate(77deg)')(data)
    data.forEach((value) => {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(255)
    })
  })

  it('reuses a compiled recipe', () => {
    expect(compileFilter('sepia(0.3)')).toBe(compileFilter('sepia(0.3)'))
  })
})

describe('the looks in the app', () => {
  it('every preset recipe compiles, and uses only functions this engine supports', () => {
    for (const preset of filterPresets) {
      expect(() => compileFilter(preset.css), preset.id).not.toThrow()
      if (preset.css !== 'none') {
        const names = [...preset.css.matchAll(/([a-z-]+)\(/g)].map((m) => m[1])
        names.forEach((name) => expect((SUPPORTED_FILTER_FUNCTIONS as readonly string[]).includes(name), `${preset.id} uses ${name}`).toBe(true))
      }
    }
  })

  it('Noir and Mono make every pixel grey, Original changes nothing', () => {
    for (const id of ['noir', 'mono', 'silver']) {
      const css = filterPresets.find((p) => p.id === id)!.css
      const [r, g, b] = run(css, [201, 137, 126, 255])
      expect(Math.abs(r - g), id).toBeLessThanOrEqual(8)
      expect(Math.abs(g - b), id).toBeLessThanOrEqual(8)
    }
    expect(run('none', [201, 137, 126, 255])).toEqual([201, 137, 126, 255])
  })
})
