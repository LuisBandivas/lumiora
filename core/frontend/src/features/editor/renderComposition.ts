import type { Template } from '../templates/catalog'
import { drawCompositionFrame, type FilterMode } from './drawCompositionFrame'
import { defaultExportOptions, exportDimensions, STANDARD_WIDTH, type ExportOptions } from '../export/exportOptions'
import { resolveEdits, type EditSettings } from './useEditSettings'
import { loadEditFonts } from './fonts'

export const EXPORT_WIDTH = STANDARD_WIDTH

let filterSupport: boolean | undefined

// Safari accepts `ctx.filter = ...` without applying it, so test by drawing a pixel.
function supportsCanvasFilter() {
  if (filterSupport !== undefined) return filterSupport
  const probe = document.createElement('canvas')
  probe.width = probe.height = 1
  const context = probe.getContext('2d', { willReadFrequently: true })
  if (!context) return (filterSupport = false)
  context.filter = 'grayscale(1)'
  context.fillStyle = 'rgb(255, 0, 0)'
  context.fillRect(0, 0, 1, 1)
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data
  return (filterSupport = r === g && g === b)
}

/**
 * Saved images and clips always carry the filter. Where the browser's canvas applies it, use that (it is fast);
 * where it does not, apply the same recipe to the pixels ourselves, so a save is never silently unfiltered.
 */
export function chooseFilterMode(): FilterMode {
  return supportsCanvasFilter() ? 'native' : 'pixels'
}

export function loadImage(url: string) {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = url
  return image.decode().then(() => image)
}

export async function loadEditImages(edits: EditSettings) {
  const urls = [edits.backgroundUrl, ...edits.overlays.filter((item) => item.kind === 'image').map((item) => item.src)].filter((url): url is string => Boolean(url))
  const images = await Promise.all([...new Set(urls)].map(async (url) => [url, await loadImage(url)] as const))
  return new Map(images)
}

/**
 * Renders the composition to a PNG from the original photos and edit choices. The default is the standard
 * 1200 px wide image; `options` picks a larger size, a print sheet, or a transparent background.
 */
export async function renderComposition(template: Template, slots: (string | null)[], edits: EditSettings, options: ExportOptions = defaultExportOptions): Promise<Blob> {
  await loadEditFonts(edits)
  await document.fonts.ready
  const { width, height, placement } = exportDimensions(template.aspect, options)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable')
  const images = await Promise.all(slots.map((url) => (url ? loadImage(url) : null)))
  const editImages = await loadEditImages(edits)
  const onSheet = placement.width !== width || placement.height !== height
  if (onSheet && !options.transparent) {
    // A print sheet is wider or taller than the composition; the margin takes the frame's own colour.
    context.fillStyle = resolveEdits(edits, template).frame.background
    context.fillRect(0, 0, width, height)
  }
  context.translate(placement.x, placement.y)
  drawCompositionFrame(context, template, images, edits, placement.width, placement.height, [], editImages, { transparent: options.transparent, filterMode: chooseFilterMode() })
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image'))), 'image/png')
  })
}
