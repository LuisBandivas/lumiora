/**
 * The choices on the Export screen for the PNG download, share and copy. Saving to the gallery always uses the
 * standard size, so the stored file stays small and predictable.
 */
export type ExportSize = 'standard' | 'large' | 'print-4x6' | 'print-2x6'

export interface ExportOptions {
  size: ExportSize
  /** Leave out the frame colour and any custom background, so only photos, caption and stickers are drawn. */
  transparent: boolean
}

export const defaultExportOptions: ExportOptions = { size: 'standard', transparent: false }

export const STANDARD_WIDTH = 1200
/** Print sheets are 300 pixels per inch, the usual photo-lab resolution. */
export const PRINT_DPI = 300
/** Kept under the 16.7 million pixel canvas limit of iPhone Safari, with a little room to spare. */
export const MAX_EXPORT_PIXELS = 16_000_000

export const sizeChoices: { id: ExportSize; label: string }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'large', label: 'Large (2×)' },
  { id: 'print-4x6', label: 'Print 4×6 in' },
  { id: 'print-2x6', label: 'Print 2×6 in' },
]

export interface ExportDimensions {
  width: number
  height: number
  /** Where the composition sits on the sheet. It fills the whole image except for the print sizes. */
  placement: { x: number; y: number; width: number; height: number }
  /** True when the large size was reduced so a tall template still fits a phone's canvas limit. */
  capped: boolean
}

const sheets: Record<'print-4x6' | 'print-2x6', { width: number; height: number }> = {
  'print-4x6': { width: 4 * PRINT_DPI, height: 6 * PRINT_DPI },
  'print-2x6': { width: 2 * PRINT_DPI, height: 6 * PRINT_DPI },
}

/** Pixel size of the finished PNG for a composition with the given width / height ratio. */
export function exportDimensions(aspect: number, { size }: Pick<ExportOptions, 'size'>): ExportDimensions {
  if (size === 'print-4x6' || size === 'print-2x6') {
    const sheet = sheets[size]
    // Fit the whole composition inside the sheet, centred, without cropping or stretching it.
    const fitsWidth = aspect >= sheet.width / sheet.height
    const width = fitsWidth ? sheet.width : Math.round(sheet.height * aspect)
    const height = fitsWidth ? Math.round(sheet.width / aspect) : sheet.height
    return { ...sheet, placement: { x: Math.round((sheet.width - width) / 2), y: Math.round((sheet.height - height) / 2), width, height }, capped: false }
  }
  let width = size === 'large' ? STANDARD_WIDTH * 2 : STANDARD_WIDTH
  let capped = false
  if (width * (width / aspect) > MAX_EXPORT_PIXELS) {
    width = Math.floor(Math.sqrt(MAX_EXPORT_PIXELS * aspect))
    capped = true
  }
  const height = Math.round(width / aspect)
  return { width, height, placement: { x: 0, y: 0, width, height }, capped }
}

const suffixes: Record<ExportSize, string> = { standard: '', large: '-2x', 'print-4x6': '-4x6', 'print-2x6': '-2x6' }

export function exportFilename(templateId: string, { size, transparent }: ExportOptions) {
  return `ephemora-${templateId}${suffixes[size]}${transparent ? '-transparent' : ''}.png`
}

/** A short line for the screen, such as "PNG · 2400 × 2664 px". */
export function describeExport(dimensions: ExportDimensions, { size, transparent }: ExportOptions) {
  const print = size === 'print-4x6' ? ' · 4×6 in at 300 dpi' : size === 'print-2x6' ? ' · 2×6 in at 300 dpi' : ''
  return `PNG · ${dimensions.width} × ${dimensions.height} px${print}${transparent ? ' · transparent background' : ''}`
}

/** Options as a string, to tell when a prepared image no longer matches the choices. */
export const optionsKey = (options: ExportOptions) => `${options.size}:${options.transparent ? 't' : 'o'}`
