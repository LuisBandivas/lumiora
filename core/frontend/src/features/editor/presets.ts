// Photo style presets. These are separate from application UI tokens (src/styles/index.css) so a new
// composition aesthetic never needs a new app theme. The starting set is placeholder content.

export interface FramePreset {
  id: string
  label: string
  background: string
  /** Caption color that stays readable on the background. */
  ink: string
}

export interface FilterPreset {
  id: string
  label: string
  /** A CSS filter string, so export can reuse it with canvas `ctx.filter`. */
  css: string
}

/** Strength of the empty-slot tint, used by previews (CSS) and the export (canvas alpha). */
export const PLACEHOLDER_ALPHA = 0.12

/** A tint of the frame's own ink, so empty slots stay visible on both light and dark frames. */
export const placeholderBackground = (frame: FramePreset) =>
  `color-mix(in srgb, ${frame.ink} ${PLACEHOLDER_ALPHA * 100}%, transparent)`

export const framePresets: FramePreset[] = [
  { id: 'white', label: 'White', background: '#ffffff', ink: '#16161a' },
  { id: 'black', label: 'Black', background: '#111114', ink: '#f6f6f4' },
  { id: 'cream', label: 'Cream', background: '#f3ead7', ink: '#4a3f2a' },
  { id: 'pink', label: 'Pastel pink', background: '#f8d7e3', ink: '#6b3a4e' },
  { id: 'sage', label: 'Sage', background: '#d5e3d3', ink: '#33473a' },
  { id: 'sky', label: 'Sky', background: '#d7e6f5', ink: '#2f4560' },
  { id: 'lilac', label: 'Lilac', background: '#e6dcf2', ink: '#463a5c' },
  { id: 'butter', label: 'Butter', background: '#f8eec2', ink: '#5a4a17' },
  { id: 'terracotta', label: 'Terracotta', background: '#a8512f', ink: '#fff4ea' },
  { id: 'midnight', label: 'Midnight', background: '#1d2a44', ink: '#e8eefc' },
]

// Looks are built from CSS filter functions only (grayscale, sepia, contrast, brightness, saturate, hue-rotate), so the
// preview and the exported PNG apply exactly the same recipe through canvas `ctx.filter`. Blur is left out on purpose:
// it is measured in pixels, so it would look different at preview size and export size. Tints use the technique of
// sepia() between two opposite hue-rotate() calls; the names are original.
export const filterPresets: FilterPreset[] = [
  { id: 'original', label: 'Original', css: 'none' },
  { id: 'mono', label: 'Mono', css: 'grayscale(1) contrast(1.1)' },
  { id: 'pastel', label: 'Pastel', css: 'saturate(0.7) brightness(1.1) contrast(0.9)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(0.45) contrast(0.95) saturate(1.1)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.2) saturate(1.2) hue-rotate(-8deg)' },
  { id: 'noir', label: 'Noir', css: 'grayscale(1) contrast(1.4) brightness(0.95)' },
  { id: 'faded', label: 'Faded', css: 'contrast(0.85) brightness(1.1) saturate(0.8) sepia(0.12)' },
  { id: 'matte', label: 'Matte', css: 'contrast(0.88) saturate(0.85) brightness(1.04) sepia(0.08)' },
  { id: 'cool', label: 'Cool', css: 'hue-rotate(-190deg) sepia(0.35) saturate(1.4) hue-rotate(190deg) brightness(1.02)' },
  { id: 'golden', label: 'Golden hour', css: 'sepia(0.25) saturate(1.3) brightness(1.06) contrast(1.05)' },
  { id: 'sunset', label: 'Sunset', css: 'sepia(0.35) saturate(1.5) hue-rotate(-18deg) contrast(1.05) brightness(1.04)' },
  { id: 'rose', label: 'Rosé', css: 'sepia(0.2) hue-rotate(-35deg) saturate(1.3) brightness(1.05)' },
  { id: 'mint', label: 'Mint', css: 'hue-rotate(-115deg) sepia(0.4) saturate(1.7) hue-rotate(115deg) brightness(1.03)' },
  { id: 'dusk', label: 'Dusk', css: 'hue-rotate(-250deg) sepia(0.35) saturate(1.5) hue-rotate(250deg) contrast(1.08) brightness(0.95)' },
  { id: 'punch', label: 'Punch', css: 'contrast(1.25) saturate(1.35)' },
  { id: 'bright', label: 'Bright', css: 'brightness(1.18) contrast(0.95) saturate(1.05)' },
  { id: 'silver', label: 'Silver', css: 'grayscale(1) contrast(1.15) brightness(1.08) sepia(0.08) hue-rotate(185deg)' },
]

export const CAPTION_MAX_LENGTH = 30
