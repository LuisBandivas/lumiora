import type { Template } from './catalog'
import { gridOf, type Layout } from './layout'
import { findFrameStyle } from './frameStyles'

/** The two choices from Choose look that change a composition's shape. Missing values (older saves) mean neither. */
export interface ShapeChoice {
  /** Turns the grid on its side: a vertical strip becomes a row of photos, a 2 x 3 grid becomes 3 x 2. */
  rotated?: boolean
  frameStyleId?: string
}

/**
 * A composition's measurements in one absolute unit (the template's own width is 100), so the photo cells, the margins
 * and the caption band keep their real size when the grid is turned or a frame style adds room.
 */
export interface Proportions {
  columns: number
  rows: number
  cellWidth: number
  cellHeight: number
  padding: number
  gap: number
  header: number
  captionHeight: number
  captionFont: number
}

export const proportionsOf = (template: Pick<Template, 'columns' | 'photoCount' | 'layout' | 'cellRatio'>): Proportions => {
  const { columns, rows } = gridOf(template.columns, template.photoCount)
  const { padding, gap, captionHeight, captionFont, header } = template.layout
  const cellWidth = (100 - 2 * padding - gap * (columns - 1)) / columns
  return { columns, rows, cellWidth, cellHeight: cellWidth / template.cellRatio, padding, gap, header: header ?? 0, captionHeight, captionFont }
}

export const sizeOf = (p: Proportions) => ({
  width: 2 * p.padding + p.columns * p.cellWidth + (p.columns - 1) * p.gap,
  height: 2 * p.padding + p.header + p.rows * p.cellHeight + (p.rows - 1) * p.gap + p.gap + p.captionHeight,
})

/**
 * Turning the grid swaps rows and columns and keeps each photo's shape. A grid with as many rows as columns (one photo,
 * 2 x 2) would look the same, so there the photo cells themselves turn: a portrait becomes a landscape.
 */
export function rotate(p: Proportions, photoCount: number): Proportions {
  if (p.rows === p.columns) return { ...p, cellWidth: p.cellHeight, cellHeight: p.cellWidth }
  const columns = p.rows
  return { ...p, columns, rows: gridOf(columns, photoCount).rows }
}

/** Whether turning this template changes anything at all (a square single photo or a square grid of squares does not). */
export const canRotate = (template: Pick<Template, 'columns' | 'photoCount' | 'cellRatio'>) =>
  gridOf(template.columns, template.photoCount).rows !== template.columns || Math.abs(template.cellRatio - 1) > 0.01

function toLayout(p: Proportions): { layout: Layout; aspect: number } {
  const { width, height } = sizeOf(p)
  const percent = (value: number) => (value * 100) / width
  return {
    layout: {
      padding: percent(p.padding),
      gap: percent(p.gap),
      header: percent(p.header),
      captionHeight: percent(p.captionHeight),
      captionFont: percent(p.captionFont),
    },
    aspect: width / height,
  }
}

/**
 * The template as it is drawn: turned if the person chose that, with room for the chosen frame style. The id, photo
 * count and defaults stay the same, so photos and edits still belong to the same template.
 */
export function shapeTemplate(template: Template, choice: ShapeChoice): Template {
  const style = findFrameStyle(choice.frameStyleId)
  if (!choice.rotated && !style.reshape) return template
  let proportions = proportionsOf(template)
  if (choice.rotated) proportions = rotate(proportions, template.photoCount)
  if (style.reshape) {
    const { width, height } = sizeOf(proportions)
    proportions = style.reshape(proportions, Math.min(width, height))
  }
  const { layout, aspect } = toLayout(proportions)
  return { ...template, columns: proportions.columns, layout, cellRatio: proportions.cellWidth / proportions.cellHeight, aspect }
}

export type Orientation = 'vertical' | 'horizontal'

export const orientationOf = (aspect: number): Orientation => (aspect > 1 ? 'horizontal' : 'vertical')
