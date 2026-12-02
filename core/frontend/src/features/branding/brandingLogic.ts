export const WELCOME_MAX = 200
export const LOGO_MAX_BYTES = 1_048_576
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/** A full lower-case hex colour, null when the field is empty (clears the colour), or 'invalid'. */
export function normalizeAccent(value: string): string | null | 'invalid' {
  const text = value.trim().toLowerCase()
  if (!text) return null
  return /^#[0-9a-f]{6}$/.test(text) ? text : 'invalid'
}

function luminance(hex: string) {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrastRatio(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** Black or white, whichever reads better on the colour. Either choice is at least 4.5:1 for the better of the two. */
export function readableTextOn(accent: string) {
  return contrastRatio(accent, '#000000') >= contrastRatio(accent, '#ffffff') ? '#000000' : '#ffffff'
}

/** A message for people when the file cannot be used as a logo, or null when it can. */
export function validateLogoFile(file: Pick<File, 'type' | 'size'>): string | null {
  if (!LOGO_TYPES.includes(file.type)) return 'Use a PNG, JPEG or WebP image.'
  if (file.size > LOGO_MAX_BYTES) return 'The logo must be 1 MB or smaller.'
  return null
}
