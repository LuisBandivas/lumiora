import type { Proportions } from './shape'

/**
 * A frame style is the decoration around the photos, chosen on Choose look and independent of the frame colour.
 * `reshape` makes room for it (in the composition's own units; `short` is the short side).
 */
export interface FrameStyle {
  id: string
  label: string
  description: string
  reshape?: (p: Proportions, short: number) => Proportions
}

export const frameStyles: FrameStyle[] = [
  { id: 'bare', label: 'Bare', description: 'Just your photos and the frame colour.' },
]

export const findFrameStyle = (id: string | null | undefined) => frameStyles.find((style) => style.id === id) ?? frameStyles[0]
