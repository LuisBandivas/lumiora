import type { Template } from '../templates/catalog'
import { compositionGeometry } from '../templates/layout'
import { findFrameStyle, siteUrl, type DecorScene } from '../templates/frameStyles'
import type { FramePreset } from './presets'

/** Where every photo cell sits on a canvas of the given size. */
export function cellsOf(template: Template, width: number, height: number) {
  const { padding, gap, columns, gridTop, cellWidth, cellHeight } = compositionGeometry(template, width, height)
  return Array.from({ length: template.photoCount }, (_, i) => ({
    x: padding + (i % columns) * (cellWidth + gap),
    y: gridTop + Math.floor(i / columns) * (cellHeight + gap),
    width: cellWidth,
    height: cellHeight,
  }))
}

export function decorScene(template: Template, width: number, height: number, frame: FramePreset, date = new Date()): DecorScene {
  const { padding, gridTop, gridHeight } = compositionGeometry(template, width, height)
  return { width, height, padding, gridTop, gridBottom: gridTop + gridHeight, cells: cellsOf(template, width, height), ink: frame.ink, background: frame.background, siteUrl: siteUrl(), date }
}

/** Draws the frame style's marks (wordmark, rules, sprockets…). The same call serves the preview layer and exports. */
export function drawFrameDecor(context: CanvasRenderingContext2D, template: Template, frameStyleId: string | undefined, frame: FramePreset, width: number, height: number) {
  const style = findFrameStyle(frameStyleId)
  if (!style.decorate) return
  style.decorate(context, decorScene(template, width, height, frame))
}

/** Corner radius for each photo in pixels, from the style's share of the photo's short side. */
export const photoRadiusFor = (frameStyleId: string | undefined, cellWidth: number, cellHeight: number) =>
  (findFrameStyle(frameStyleId).photoRadius ?? 0) * Math.min(cellWidth, cellHeight)
