/**
 * Applies a CSS filter recipe (for example "sepia(0.2) contrast(1.1)") to image pixels in plain JavaScript.
 *
 * Why: saving a filtered image or clip normally uses the canvas's own `filter`. Some browsers (Safari has been the
 * holdout) accept that setting but ignore it, which would silently save an unfiltered picture. This engine does the
 * same maths on the pixels, so the saved file matches the preview in every browser. The formulas are the ones in the
 * CSS Filter Effects specification, and each step's result is clamped to the 0 to 1 range before the next step, as
 * browsers do. It is checked against Chrome's native filter in the browser (see docs/CODING.md).
 */

/** The filter functions this engine understands. Recipes in presets.ts may only use these. */
export const SUPPORTED_FILTER_FUNCTIONS = ['grayscale', 'sepia', 'contrast', 'brightness', 'saturate', 'hue-rotate', 'invert', 'opacity'] as const
type FilterFunction = (typeof SUPPORTED_FILTER_FUNCTIONS)[number]

/** A step that turns each colour channel on its own: brightness, contrast and invert. */
type Linear = { kind: 'linear'; slope: number; intercept: number }
/** A step that mixes the three colour channels: a 3 x 3 matrix, row by row. */
type Matrix = { kind: 'matrix'; m: number[] }
type Alpha = { kind: 'alpha'; amount: number }
type Step = Linear | Matrix | Alpha
/** One step of a filter recipe, shared with the graphics-card version (filterGl.ts). */
export type FilterStep = Step

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** CSS accepts a number or a percentage for the amount of most filters. */
function amountOf(raw: string, name: string): number {
  const value = raw.trim()
  const parsed = value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`Invalid ${name}() amount: ${raw}`)
  return parsed
}

function degreesOf(raw: string): number {
  const value = raw.trim()
  const number = Number.parseFloat(value)
  if (!Number.isFinite(number)) throw new Error(`Invalid hue-rotate() angle: ${raw}`)
  if (value.endsWith('deg')) return number
  if (value.endsWith('grad')) return number * 0.9
  if (value.endsWith('rad')) return (number * 180) / Math.PI
  if (value.endsWith('turn')) return number * 360
  return number // a bare 0
}

function stepFor(name: FilterFunction, argument: string): Step {
  if (name === 'hue-rotate') {
    const radians = (degreesOf(argument) * Math.PI) / 180
    const [c, s] = [Math.cos(radians), Math.sin(radians)]
    return {
      kind: 'matrix',
      m: [
        0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
        0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
        0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
      ],
    }
  }
  const amount = amountOf(argument, name)
  switch (name) {
    case 'grayscale': {
      const a = 1 - clamp01(amount)
      return {
        kind: 'matrix',
        m: [
          0.2126 + 0.7874 * a, 0.7152 - 0.7152 * a, 0.0722 - 0.0722 * a,
          0.2126 - 0.2126 * a, 0.7152 + 0.2848 * a, 0.0722 - 0.0722 * a,
          0.2126 - 0.2126 * a, 0.7152 - 0.7152 * a, 0.0722 + 0.9278 * a,
        ],
      }
    }
    case 'sepia': {
      const a = 1 - clamp01(amount)
      return {
        kind: 'matrix',
        m: [
          0.393 + 0.607 * a, 0.769 - 0.769 * a, 0.189 - 0.189 * a,
          0.349 - 0.349 * a, 0.686 + 0.314 * a, 0.168 - 0.168 * a,
          0.272 - 0.272 * a, 0.534 - 0.534 * a, 0.131 + 0.869 * a,
        ],
      }
    }
    case 'saturate':
      return {
        kind: 'matrix',
        m: [
          0.213 + 0.787 * amount, 0.715 - 0.715 * amount, 0.072 - 0.072 * amount,
          0.213 - 0.213 * amount, 0.715 + 0.285 * amount, 0.072 - 0.072 * amount,
          0.213 - 0.213 * amount, 0.715 - 0.715 * amount, 0.072 + 0.928 * amount,
        ],
      }
    case 'brightness':
      return { kind: 'linear', slope: amount, intercept: 0 }
    case 'contrast':
      return { kind: 'linear', slope: amount, intercept: -0.5 * amount + 0.5 }
    case 'invert': {
      const a = clamp01(amount)
      return { kind: 'linear', slope: 1 - 2 * a, intercept: a }
    }
    case 'opacity':
      return { kind: 'alpha', amount: clamp01(amount) }
  }
}

/** Reads a recipe into steps. "none" is no steps. Throws for a function this engine does not know. */
export function parseFilter(css: string): Step[] {
  const text = css.trim()
  if (text === '' || text === 'none') return []
  const steps: Step[] = []
  const pattern = /([a-z-]+)\(([^)]*)\)/gy
  let consumed = 0
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const name = match[1] as FilterFunction
    if (!SUPPORTED_FILTER_FUNCTIONS.includes(name)) throw new Error(`Unsupported filter function: ${name}()`)
    steps.push(stepFor(name, match[2]))
    consumed = pattern.lastIndex
    while (text[consumed] === ' ') { consumed++; pattern.lastIndex = consumed }
  }
  if (consumed !== text.length) throw new Error(`Could not read the filter: ${css}`)
  return steps
}

type Pass =
  | { kind: 'lut'; table: Uint8ClampedArray }
  | { kind: 'matrix'; m: number[] }
  /** A matrix straight followed by a table, done in one sweep over the pixels. */
  | { kind: 'matrixLut'; m: number[]; table: Uint8ClampedArray }
  | { kind: 'alpha'; amount: number }

/** A matrix whose three rows are the same turns every colour into one grey, so the sum is worked out once. */
const isGreyMatrix = (m: number[]) =>
  [0, 1, 2].every((column) => Math.abs(m[column] - m[3 + column]) < 1e-9 && Math.abs(m[column] - m[6 + column]) < 1e-9)

/** Joins a matrix with the table that follows it, which is the shape of every greyscale look (grey, then contrast). */
function fuse(passes: Pass[]): Pass[] {
  const fused: Pass[] = []
  for (let i = 0; i < passes.length; i++) {
    const pass = passes[i]
    const next = passes[i + 1]
    if (pass.kind === 'matrix' && next?.kind === 'lut') {
      fused.push({ kind: 'matrixLut', m: pass.m, table: next.table })
      i++
    } else {
      fused.push(pass)
    }
  }
  return fused
}

/** Rounds a channel value to a whole number between 0 and 255. */
const byte = (value: number) => (value <= 0 ? 0 : value >= 255 ? 255 : (value + 0.5) | 0)

/**
 * Runs of per-channel steps (brightness, contrast, invert) collapse into one 256-entry lookup table, which is exact
 * because each step depends only on the channel's own value. Channel-mixing steps stay as matrices.
 */
function passesFor(steps: Step[]): Pass[] {
  const passes: Pass[] = []
  let run: Linear[] = []
  const flush = () => {
    if (run.length === 0) return
    const table = new Uint8ClampedArray(256)
    for (let level = 0; level < 256; level++) {
      let value = level / 255
      for (const step of run) value = clamp01(value * step.slope + step.intercept)
      table[level] = Math.round(value * 255)
    }
    passes.push({ kind: 'lut', table })
    run = []
  }
  for (const step of steps) {
    if (step.kind === 'linear') {
      run.push(step)
    } else {
      flush()
      passes.push(step)
    }
  }
  flush()
  return passes
}

/** RGBA bytes, as in ImageData.data. Assigning to a Uint8ClampedArray rounds and clamps to 0 to 255. */
export type Pixels = Uint8ClampedArray

const compiled = new Map<string, (pixels: Pixels) => void>()

/** Turns a recipe into a function that filters pixels in place. Recipes are compiled once and reused. */
export function compileFilter(css: string): (pixels: Pixels) => void {
  const cached = compiled.get(css)
  if (cached) return cached
  const passes = fuse(passesFor(parseFilter(css)))
  const apply = (pixels: Pixels) => {
    for (const pass of passes) {
      if (pass.kind === 'lut') {
        const { table } = pass
        for (let i = 0; i < pixels.length; i += 4) {
          pixels[i] = table[pixels[i]]
          pixels[i + 1] = table[pixels[i + 1]]
          pixels[i + 2] = table[pixels[i + 2]]
        }
      } else if (pass.kind === 'matrixLut' || pass.kind === 'matrix') {
        const table = pass.kind === 'matrixLut' ? pass.table : null
        const [a, b, c, d, e, f, g, h, k] = pass.m
        if (isGreyMatrix(pass.m)) {
          for (let i = 0; i < pixels.length; i += 4) {
            const grey = byte(a * pixels[i] + b * pixels[i + 1] + c * pixels[i + 2])
            const value = table ? table[grey] : grey
            pixels[i] = value
            pixels[i + 1] = value
            pixels[i + 2] = value
          }
        } else {
          for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i]
            const gr = pixels[i + 1]
            const bl = pixels[i + 2]
            const x = byte(a * r + b * gr + c * bl)
            const y = byte(d * r + e * gr + f * bl)
            const z = byte(g * r + h * gr + k * bl)
            pixels[i] = table ? table[x] : x
            pixels[i + 1] = table ? table[y] : y
            pixels[i + 2] = table ? table[z] : z
          }
        }
      } else {
        for (let i = 3; i < pixels.length; i += 4) pixels[i] = pixels[i] * pass.amount
      }
    }
  }
  compiled.set(css, apply)
  return apply
}
