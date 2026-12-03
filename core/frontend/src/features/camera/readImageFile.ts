const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 15 * 1024 * 1024

export const acceptAttribute = ACCEPTED_TYPES.join(',')

/** `warning` is advice, not a failure: the photo is still used. */
export type ReadResult = { url: string; warning?: string } | { error: string }

/** About 24 megapixels (for example 6000 × 4000). A decoded photo costs 4 bytes a pixel, so this is already ~100 MB. */
export const LARGE_IMAGE_PIXELS = 24_000_000

/** Advice for a photo whose decoded size could slow a phone, even though its file is under the 15 MB limit. */
export function imageSizeWarning(name: string, width: number, height: number): string | undefined {
  const pixels = width * height
  if (pixels < LARGE_IMAGE_PIXELS) return undefined
  const megapixels = Math.round(pixels / 1_000_000)
  return `${name} is very large (${megapixels} megapixels). It was added, but it may slow this page down on a phone. A smaller copy looks the same on a strip.`
}

// Validates type, size and decodability locally. The file never leaves the browser.
export async function readImageFile(file: File): Promise<ReadResult> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return { error: `${file.name}: use a JPEG, PNG or WebP image.` }
  }
  if (file.size > MAX_BYTES) {
    return { error: `${file.name}: file is larger than 15 MB.` }
  }
  let warning: string | undefined
  try {
    const bitmap = await createImageBitmap(file)
    warning = imageSizeWarning(file.name, bitmap.width, bitmap.height)
    bitmap.close()
  } catch {
    return { error: `${file.name}: this image could not be read.` }
  }
  return { url: URL.createObjectURL(file), ...(warning ? { warning } : {}) }
}
