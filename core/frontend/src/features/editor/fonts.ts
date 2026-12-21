import { useEffect } from 'react'
import type { EditSettings } from './useEditSettings'
import { findFrameStyle } from '../templates/frameStyles'

export type FontCategory = 'serif' | 'sans' | 'display' | 'script' | 'mono'

export interface FontPreset {
  id: string
  label: string
  css: string
  category: FontCategory
  /** Served by Google Fonts and loaded on first use; the four bundled fonts leave this out. */
  google?: { family: string; weights: number[] }
}

export const fontCategories: { id: FontCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'serif', label: 'Serif' },
  { id: 'sans', label: 'Sans serif' },
  { id: 'display', label: 'Display' },
  { id: 'script', label: 'Script' },
  { id: 'mono', label: 'Typewriter' },
]

const fallback: Record<FontCategory, string> = { serif: 'Georgia, serif', sans: 'sans-serif', display: 'sans-serif', script: 'cursive', mono: 'monospace' }

const google = (label: string, category: FontCategory, weights = [400], family = label): FontPreset => ({
  id: family.toLowerCase().replace(/\s+/g, '-'),
  label,
  css: `"${family}", ${fallback[category]}`,
  category,
  google: { family, weights },
})

const full = [400, 500, 600, 700]

/**
 * Curated, not the whole catalogue: families chosen to suit keepsake prints (editorial serifs, quiet sans serifs,
 * wedding scripts, a few posters and typewriters). Every family and weight here was checked against the Google Fonts
 * CSS API, which refuses a request for a weight a family does not have.
 */
export const fontPresets: FontPreset[] = [
  { id: 'default', label: 'Original', css: 'Georgia, "Times New Roman", serif', category: 'serif' },
  { id: 'cormorant', label: 'Classic serif', css: '"Ephemora Cormorant", Georgia, serif', category: 'serif' },
  { id: 'sans', label: 'Clean sans serif', css: '"Ephemora Inter", sans-serif', category: 'sans' },
  { id: 'handwriting', label: 'Handwriting', css: '"Ephemora Caveat", cursive', category: 'script' },

  google('Playfair Display', 'serif', full),
  google('Lora', 'serif', full),
  google('EB Garamond', 'serif', full),
  google('Libre Baskerville', 'serif', [400, 700]),
  google('Crimson Pro', 'serif', full),
  google('Fraunces', 'serif', full),
  google('Bodoni Moda', 'serif', full),
  google('Spectral', 'serif', full),
  google('DM Serif Display', 'serif'),
  google('Prata', 'serif'),
  google('Gilda Display', 'serif'),
  google('Yeseva One', 'serif'),

  google('Montserrat', 'sans', full),
  google('Raleway', 'sans', full),
  google('Poppins', 'sans', full),
  google('Josefin Sans', 'sans', full),
  google('Jost', 'sans', full),
  google('DM Sans', 'sans', full),
  google('Work Sans', 'sans', full),
  google('Outfit', 'sans', full),
  google('Quicksand', 'sans', full),
  google('Nunito', 'sans', full),
  google('Manrope', 'sans', full),
  google('Lexend', 'sans', full),
  google('Tenor Sans', 'sans'),

  google('Cinzel', 'display', full),
  google('Cinzel Decorative', 'display', [400, 700]),
  google('Marcellus', 'display'),
  google('Italiana', 'display'),
  google('Forum', 'display'),
  google('Poiret One', 'display'),
  google('Limelight', 'display'),
  google('Abril Fatface', 'display'),
  google('Bebas Neue', 'display'),
  google('Oswald', 'display', full),
  google('Anton', 'display'),
  google('Syne', 'display', full),
  google('Unica One', 'display'),
  google('Righteous', 'display'),
  google('Monoton', 'display'),

  google('Great Vibes', 'script'),
  google('Pinyon Script', 'script'),
  google('Parisienne', 'script'),
  google('Allura', 'script'),
  google('Mrs Saint Delafield', 'script'),
  google('La Belle Aurore', 'script'),
  google('Dancing Script', 'script', full),
  google('Sacramento', 'script'),
  google('Satisfy', 'script'),
  google('Pacifico', 'script'),
  google('Homemade Apple', 'script'),
  google('Shadows Into Light', 'script'),
  google('Indie Flower', 'script'),
  google('Kalam', 'script', [400, 700]),
  google('Patrick Hand', 'script'),
  google('Amatic SC', 'script', [400, 700]),

  google('Special Elite', 'mono'),
  google('Courier Prime', 'mono', [400, 700]),
  google('Space Mono', 'mono', [400, 700]),
  google('IBM Plex Mono', 'mono', full),
  google('JetBrains Mono', 'mono', full),
]

export const findFont = (id: string | null | undefined) => fontPresets.find((font) => font.id === id)

export const fontFamilyFor = (id: string | null | undefined) =>
  id === 'default' || !id ? 'Georgia, "Times New Roman", serif' : findFont(id)?.css ?? fontPresets[0].css

export const GOOGLE_FONTS_CSS = 'https://fonts.googleapis.com/css2'

const familyParam = (family: string) => family.replace(/ /g, '+')

/** The stylesheet address for one family with all the weights it has. */
export const fontStylesheetUrl = (font: FontPreset) =>
  font.google ? `${GOOGLE_FONTS_CSS}?family=${familyParam(font.google.family)}:wght@${font.google.weights.join(';')}&display=swap` : null

const requested = new Map<string, Promise<void>>()

/**
 * Makes a font ready to draw. Bundled fonts already are; a Google family gets its stylesheet added once and then its
 * files fetched. Never rejects: if the network is down, text falls back to the next family in the stack.
 */
export function ensureFont(id: string | null | undefined): Promise<void> {
  const font = findFont(id)
  const url = font && fontStylesheetUrl(font)
  if (!font || typeof document === 'undefined') return Promise.resolve()
  // A bundled font downloads only when something on the page uses it; canvas text does not count, so ask for it.
  if (!font.google || !url) return Promise.all([500, 600].map((weight) => document.fonts?.load(`${weight} 1em ${font.css}`))).then(() => undefined, () => undefined)
  const existing = requested.get(font.id)
  if (existing) return existing
  const family = font.google.family
  const ready = new Promise<void>((resolve) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = url
    link.dataset.font = font.id
    link.onload = () => resolve()
    link.onerror = () => resolve()
    document.head.append(link)
  })
    .then(() => Promise.all(font.google!.weights.map((weight) => document.fonts?.load(`${weight} 1em "${family}"`))))
    .then(() => undefined, () => undefined)
  requested.set(font.id, ready)
  return ready
}

/** Every font the edits use: the caption's and each text item's. */
export const fontIdsIn = (edits: Pick<EditSettings, 'captionFontId' | 'overlays'>) =>
  [...new Set([edits.captionFontId, ...edits.overlays.flatMap((item) => (item.kind === 'text' && item.fontId ? [item.fontId] : []))])]

/**
 * Waits for every font the edits use, including the frame style's own marks, so an export never draws in a fallback
 * font while one is still downloading.
 */
export const loadEditFonts = (edits: Pick<EditSettings, 'captionFontId' | 'overlays' | 'frameStyleId'>) =>
  Promise.all([...fontIdsIn(edits), ...(findFrameStyle(edits.frameStyleId).fonts ?? [])].map(ensureFont)).then(() => undefined)

/** Loads the fonts a preview shows (for example after a saved session comes back with a Google font chosen). */
export function useEditFonts(edits: Pick<EditSettings, 'captionFontId' | 'overlays'>) {
  const key = fontIdsIn(edits).join('|')
  useEffect(() => {
    key.split('|').forEach((id) => void ensureFont(id))
  }, [key])
}

const PREVIEW_SUFFIX = ' Ephemora Preview'

/** The family name used to show a font's own name in the picker, before the full font is needed. */
export const previewFamilyFor = (font: FontPreset) => (font.google ? `"${font.google.family}${PREVIEW_SUFFIX}", ${font.css}` : font.css)

let previewsLoaded: Promise<void> | null = null

/**
 * Shows every name in the picker in its own typeface for the cost of one small request: Google Fonts can return just
 * the letters in the names (`text=`). Those subsets are renamed before use, so they never stand in for the full font in
 * a caption or an export.
 */
export function loadFontPreviews(): Promise<void> {
  if (previewsLoaded || typeof document === 'undefined') return previewsLoaded ?? Promise.resolve()
  const fonts = fontPresets.filter((font) => font.google)
  const letters = [...new Set(fonts.map((font) => font.label).join(''))].sort().join('')
  const url = `${GOOGLE_FONTS_CSS}?${fonts.map((font) => `family=${familyParam(font.google!.family)}`).join('&')}&text=${encodeURIComponent(letters)}&display=swap`
  previewsLoaded = fetch(url)
    .then((response) => (response.ok ? response.text() : ''))
    .then((css) => {
      if (!css) return
      const style = document.createElement('style')
      style.dataset.fontPreviews = ''
      style.textContent = css.replace(/font-family: '([^']+)'/g, (_, family: string) => `font-family: '${family}${PREVIEW_SUFFIX}'`)
      document.head.append(style)
    })
    .catch(() => undefined)
  return previewsLoaded
}
