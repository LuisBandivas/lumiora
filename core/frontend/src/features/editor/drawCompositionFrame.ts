import type { Template } from '../templates/catalog'
import { compositionGeometry } from '../templates/layout'
import { PLACEHOLDER_ALPHA } from './presets'
import { findSticker, type OverlayItem } from './overlays'
import { photoAdjustAt, resolveEdits, type EditSettings } from './useEditSettings'
import { cropFor } from './photoAdjust'
import { drawFrameDecor, photoRadiusFor } from './frameDecor'
import { compileFilter } from './filterPixels'
import { getGlFilter } from './filterGl'
import type { CameraFacing } from '../camera/usePhotoSession'
import { fontFamilyFor } from './fonts'

export type FrameSource = HTMLImageElement | HTMLVideoElement | null

/**
 * How a photo's filter is applied while drawing. `native` hands the recipe to the canvas (fast, but some browsers
 * ignore it); `pixels` applies the same recipe with our own pixel maths (see filterPixels.ts), so it works everywhere.
 */
export type FilterMode = 'native' | 'pixels'

export interface FrameOptions {
  transparent?: boolean
  filterMode?: FilterMode
  /** Makes the scratch canvas the pixel filter works on. Defaults to a page canvas; tests pass their own. */
  createCanvas?: (width: number, height: number) => HTMLCanvasElement
}

let scratch: HTMLCanvasElement | null = null

function scratchCanvas(width: number, height: number, create?: FrameOptions['createCanvas']) {
  if (create) return create(width, height)
  scratch ??= document.createElement('canvas')
  if (scratch.width !== width || scratch.height !== height) {
    scratch.width = width
    scratch.height = height
  }
  return scratch
}

interface Cell { x: number; y: number; width: number; height: number }
interface Crop { x: number; y: number; width: number; height: number }

/**
 * Draws one photo into its cell with the filter recipe applied by us instead of by the canvas filter. First choice is
 * the graphics card (fast enough for every frame of a video); if that is unavailable, or fails, the same recipe is run
 * on the pixels in JavaScript. A test that passes its own scratch canvas always takes the JavaScript route.
 */
function drawPixelFiltered(context: CanvasRenderingContext2D, source: CanvasImageSource, sourceSize: { width: number; height: number }, crop: Crop, mirror: boolean, cell: Cell, css: string, create?: FrameOptions['createCanvas']) {
  const width = Math.max(1, Math.round(cell.width))
  const height = Math.max(1, Math.round(cell.height))
  const gpu = create ? null : getGlFilter()
  const filtered = gpu?.render({ image: source as TexImageSource, ...sourceSize }, crop, mirror, css, width, height)
  if (filtered) {
    context.filter = 'none'
    context.drawImage(filtered, 0, 0, width, height, cell.x, cell.y, cell.width, cell.height)
    return
  }
  const canvas = scratchCanvas(width, height, create)
  const work = canvas.getContext('2d', { willReadFrequently: true })
  if (!work) throw new Error('Canvas is unavailable')
  work.setTransform(1, 0, 0, 1, 0, 0)
  work.clearRect(0, 0, width, height)
  if (mirror) {
    work.translate(width, 0)
    work.scale(-1, 1)
  }
  work.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
  work.setTransform(1, 0, 0, 1, 0, 0)
  const pixels = work.getImageData(0, 0, width, height)
  compileFilter(css)(pixels.data)
  work.putImageData(pixels, 0, 0)
  context.filter = 'none'
  context.drawImage(canvas, 0, 0, width, height, cell.x, cell.y, cell.width, cell.height)
}

function drawOverlay(context: CanvasRenderingContext2D, item: OverlayItem, width: number, height: number, editImages: Map<string, HTMLImageElement>) {
  const unit = width / 100
  context.save()
  context.filter = 'none'
  context.translate(item.x * width, item.y * height)
  context.rotate((item.rotation * Math.PI) / 180)
  context.fillStyle = item.color
  if (item.kind === 'sticker') {
    const sticker = findSticker(item.stickerId)
    if (sticker) {
      const scale = (item.size * unit) / 24
      context.scale(scale, scale)
      context.translate(-12, -12)
      context.fill(new Path2D(sticker.path), sticker.evenodd ? 'evenodd' : 'nonzero')
    }
  } else if (item.kind === 'image') {
    const image = editImages.get(item.src)
    if (image) {
      const imageWidth = item.size * unit
      const imageHeight = imageWidth * image.naturalHeight / image.naturalWidth
      context.drawImage(image, -imageWidth / 2, -imageHeight / 2, imageWidth, imageHeight)
    }
  } else {
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = `600 ${item.size * unit}px ${fontFamilyFor(item.fontId)}`
    context.fillText(item.text, 0, 0)
  }
  context.restore()
}

/** One frame of both PNG and video export, using the same geometry and edits. */
export function drawCompositionFrame(context: CanvasRenderingContext2D, template: Template, sources: FrameSource[], edits: EditSettings, width: number, height: number, cameras: (CameraFacing | null)[] = [], editImages = new Map<string, HTMLImageElement>(), options: FrameOptions = {}) {
  const { frame, filter, caption, overlays } = resolveEdits(edits, template)
  context.filter = 'none'
  // A transparent export leaves out the frame colour and the custom background; the photos, caption and stickers stay.
  if (!options.transparent) {
    context.fillStyle = frame.background
    context.fillRect(0, 0, width, height)
  }
  if (edits.backgroundUrl && !options.transparent) {
    const image = editImages.get(edits.backgroundUrl)
    if (image) {
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
      const sourceWidth = width / scale
      const sourceHeight = height / scale
      context.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2, sourceWidth, sourceHeight, 0, 0, width, height)
    }
  }

  const { layout } = template
  const { unit, padding, gap, captionHeight, columns, gridWidth, gridTop, cellWidth, cellHeight } =
    compositionGeometry(template, width, height)

  const drawCell = (source: FrameSource, i: number, x: number, y: number) => {
    if (!source) {
      context.filter = 'none'
      context.globalAlpha = PLACEHOLDER_ALPHA
      context.fillStyle = frame.ink
      context.fillRect(x, y, cellWidth, cellHeight)
      context.globalAlpha = 1
      return
    }
    const sourceWidth = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth
    const sourceHeight = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight
    if (!sourceWidth || !sourceHeight) return
    const crop = cropFor(sourceWidth, sourceHeight, cellWidth, cellHeight, photoAdjustAt(edits, i))
    if (options.filterMode === 'pixels' && filter.css !== 'none') {
      drawPixelFiltered(
        context,
        source,
        { width: sourceWidth, height: sourceHeight },
        crop,
        source instanceof HTMLVideoElement && cameras[i] === 'user',
        { x, y, width: cellWidth, height: cellHeight },
        filter.css,
        options.createCanvas,
      )
      return
    }
    context.filter = filter.css
    if (source instanceof HTMLVideoElement && cameras[i] === 'user') {
      context.save()
      context.translate(x + cellWidth, y)
      context.scale(-1, 1)
      context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, cellWidth, cellHeight)
      context.restore()
    } else {
      context.drawImage(source, crop.x, crop.y, crop.width, crop.height, x, y, cellWidth, cellHeight)
    }
  }

  // Some frame styles round the photo corners; the clip shapes the photo and the empty-slot tint alike.
  const radius = photoRadiusFor(edits.frameStyleId, cellWidth, cellHeight)
  sources.forEach((source, i) => {
    const x = padding + (i % columns) * (cellWidth + gap)
    const y = gridTop + Math.floor(i / columns) * (cellHeight + gap)
    const clip = radius > 0 && typeof context.roundRect === 'function'
    if (clip) {
      context.save()
      context.beginPath()
      context.roundRect(x, y, cellWidth, cellHeight, radius)
      context.clip()
    }
    drawCell(source, i, x, y)
    if (clip) context.restore()
  })

  if (caption) {
    context.filter = 'none'
    context.fillStyle = frame.ink
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = `500 ${layout.captionFont * unit}px ${fontFamilyFor(edits.captionFontId)}`
    let captionText = caption
    while (captionText.length > 1 && context.measureText(captionText).width > gridWidth) {
      captionText = `${captionText.slice(0, -2)}…`
    }
    context.fillText(captionText, width / 2, height - padding - captionHeight / 2)
  }
  drawFrameDecor(context, template, edits.frameStyleId, frame, width, height)
  overlays.forEach((item) => drawOverlay(context, item, width, height, editImages))
}
