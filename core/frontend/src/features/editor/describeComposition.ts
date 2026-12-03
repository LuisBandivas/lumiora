import { findSticker, type OverlayItem } from './overlays'

interface Parts {
  templateName: string
  /** How many photo slots are filled. */
  photoCount: number
  filterLabel: string
  frameLabel: string
  caption: string
  overlays: OverlayItem[]
}

function overlayPhrase(item: OverlayItem): string {
  if (item.kind === 'text') return `text “${item.text}”`
  if (item.kind === 'sticker') return `${(findSticker(item.stickerId)?.label ?? 'sticker').toLowerCase()} sticker`
  return `your image “${item.name}”`
}

/**
 * The text alternative for a finished composition, used as the preview's accessible name. It says what a person
 * who can see the image would take in: the layout, how many photos, the look, the caption, and what was added.
 */
export function describeComposition({ templateName, photoCount, filterLabel, frameLabel, caption, overlays }: Parts): string {
  const photos = photoCount === 1 ? '1 photo' : `${photoCount} photos`
  const sentences = [`${templateName}, ${photos}, ${filterLabel} filter, ${frameLabel} frame.`]
  if (caption) sentences.push(`Caption: ${caption}.`)
  if (overlays.length) sentences.push(`Added: ${overlays.map(overlayPhrase).join(', ')}.`)
  return sentences.join(' ')
}
