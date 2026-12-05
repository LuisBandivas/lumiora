import { parseFilter, type FilterStep } from './filterPixels'

/**
 * The same filter recipes as filterPixels.ts, run on the graphics card with WebGL.
 *
 * Reading pixels back to JavaScript is slow (tens of milliseconds per photo), which is too slow to filter every frame
 * of a video in browsers whose canvas ignores `filter`. On the graphics card the photo or video frame is uploaded
 * once, filtered by a small shader and drawn straight into the composition, with no read-back. Each step's result is
 * clamped to 0 to 1 before the next, exactly as the CPU version and the browsers do. If WebGL is missing or fails, the
 * caller falls back to the CPU version, so a save never comes out unfiltered.
 */

/** Most steps a recipe may have here; the recipes in presets.ts have at most five. Longer ones use the CPU version. */
export const MAX_GL_STEPS = 8

export interface PackedSteps {
  count: number
  /** 0 per-channel (brightness, contrast, invert), 1 colour matrix, 2 opacity; one entry per step. */
  kinds: Float32Array
  /** Column-major 3 x 3 matrices, nine numbers per step, ready for `uniformMatrix3fv`. */
  matrices: Float32Array
  /** Slope and intercept per step for kind 0; the amount (first value) for kind 2. */
  linear: Float32Array
}

/** Packs a recipe into the arrays the shader reads. Returns null if the recipe has too many steps. */
export function packSteps(css: string): PackedSteps | null {
  const steps: FilterStep[] = parseFilter(css)
  if (steps.length > MAX_GL_STEPS) return null
  const kinds = new Float32Array(MAX_GL_STEPS)
  const matrices = new Float32Array(MAX_GL_STEPS * 9)
  const linear = new Float32Array(MAX_GL_STEPS * 2)
  steps.forEach((step, i) => {
    if (step.kind === 'linear') {
      kinds[i] = 0
      linear[i * 2] = step.slope
      linear[i * 2 + 1] = step.intercept
    } else if (step.kind === 'matrix') {
      kinds[i] = 1
      // Our matrices are written row by row; the shader multiplies column by column, so store the transpose.
      for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) matrices[i * 9 + column * 3 + row] = step.m[row * 3 + column]
    } else {
      kinds[i] = 2
      linear[i * 2] = step.amount
    }
  })
  return { count: steps.length, kinds, matrices, linear }
}

const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  // vUv runs from the top-left of the output (0, 0) to the bottom-right (1, 1), like the rows of an image.
  vUv = vec2((aPos.x + 1.0) * 0.5, (1.0 - aPos.y) * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec4 uCrop;            // left, top, right, bottom of the part of the source to show, as 0 to 1
uniform float uCount;
uniform float uKind[${MAX_GL_STEPS}];
uniform mat3 uMat[${MAX_GL_STEPS}];
uniform vec2 uLin[${MAX_GL_STEPS}];
void main() {
  vec2 t = vec2(mix(uCrop.x, uCrop.z, vUv.x), mix(uCrop.y, uCrop.w, vUv.y));
  vec4 c = texture2D(uTex, t);
  vec3 rgb = c.rgb;
  float a = c.a;
  for (int i = 0; i < ${MAX_GL_STEPS}; i++) {
    if (float(i) >= uCount) break;
    float kind = uKind[i];
    if (kind < 0.5) {
      rgb = clamp(rgb * uLin[i].x + uLin[i].y, 0.0, 1.0);
    } else if (kind < 1.5) {
      rgb = clamp(uMat[i] * rgb, 0.0, 1.0);
    } else {
      a = clamp(a * uLin[i].x, 0.0, 1.0);
    }
  }
  gl_FragColor = vec4(rgb * a, a);   // premultiplied, as the canvas expects
}`

export interface GlSource {
  image: TexImageSource
  /** Natural size of the image or video frame, in pixels. */
  width: number
  height: number
}

export interface GlCrop { x: number; y: number; width: number; height: number }

export interface GlFilter {
  /** Draws the cropped, optionally mirrored source filtered by `css` at the given size. Returns null if it cannot. */
  render(source: GlSource, crop: GlCrop, mirror: boolean, css: string, width: number, height: number): HTMLCanvasElement | null
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null
}

/** Sets up WebGL once. Returns null if the browser has none, or the shader will not build. */
export function createGlFilter(): GlFilter | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: false }) as WebGLRenderingContext | null
  if (!gl) return null
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  const program = gl.createProgram()
  if (!vertex || !fragment || !program) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)

  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'aPos')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

  /** Linear sampling and clamped edges are the only settings that work for any image size in WebGL 1. */
  const newTexture = () => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }
  // A video frame changes every time, so one texture is refilled on each use. A still photo never changes, and
  // uploading an <img> costs about 10 ms every time (the browser converts it again), so each still is uploaded once and
  // kept, with the least recently used dropped beyond this many.
  const videoTexture = newTexture()
  const stills = new Map<object, WebGLTexture>()
  const MAX_STILLS = 24

  const bindSource = (image: TexImageSource) => {
    if (typeof HTMLVideoElement !== 'undefined' && image instanceof HTMLVideoElement) {
      gl.bindTexture(gl.TEXTURE_2D, videoTexture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
      return
    }
    const known = stills.get(image)
    if (known) {
      stills.delete(image) // re-insert to mark it as recently used
      stills.set(image, known)
      gl.bindTexture(gl.TEXTURE_2D, known)
      return
    }
    const texture = newTexture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    stills.set(image, texture)
    if (stills.size > MAX_STILLS) {
      const [oldest, oldTexture] = stills.entries().next().value as [object, WebGLTexture]
      stills.delete(oldest)
      gl.deleteTexture(oldTexture)
    }
  }

  const uniforms = {
    crop: gl.getUniformLocation(program, 'uCrop'),
    count: gl.getUniformLocation(program, 'uCount'),
    kind: gl.getUniformLocation(program, 'uKind[0]'),
    mat: gl.getUniformLocation(program, 'uMat[0]'),
    lin: gl.getUniformLocation(program, 'uLin[0]'),
    tex: gl.getUniformLocation(program, 'uTex'),
  }
  gl.uniform1i(uniforms.tex, 0)
  const packed = new Map<string, PackedSteps | null>()

  return {
    render(source, crop, mirror, css, width, height) {
      if (gl.isContextLost()) return null
      let steps = packed.get(css)
      if (steps === undefined) {
        steps = packSteps(css)
        packed.set(css, steps)
      }
      if (!steps || !source.width || !source.height) return null
      try {
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
        }
        gl.viewport(0, 0, width, height)
        bindSource(source.image)
        const left = crop.x / source.width
        const right = (crop.x + crop.width) / source.width
        // Mirroring swaps the left and right edges of the part shown.
        gl.uniform4f(uniforms.crop, mirror ? right : left, crop.y / source.height, mirror ? left : right, (crop.y + crop.height) / source.height)
        gl.uniform1f(uniforms.count, steps.count)
        gl.uniform1fv(uniforms.kind, steps.kinds)
        gl.uniformMatrix3fv(uniforms.mat, false, steps.matrices)
        gl.uniform2fv(uniforms.lin, steps.linear)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        return gl.getError() === gl.NO_ERROR ? canvas : null
      } catch {
        return null
      }
    },
  }
}

let shared: GlFilter | null | undefined

/** One shared graphics-card filter for the page. Null means this browser cannot use it. */
export function getGlFilter(): GlFilter | null {
  if (shared === undefined) shared = createGlFilter()
  return shared
}
