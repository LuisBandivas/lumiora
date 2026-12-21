import { CompositionPreview } from '../editor/CompositionPreview'
import { defaultEdits } from '../editor/useEditSettings'
import type { Template } from './catalog'
import { shapeTemplate, type ShapeChoice } from './shape'

interface Props {
  template: Template
  /** Height of the preview in rem; width follows the export aspect ratio. */
  heightRem: number
  /** Optional CSS height (for example a clamp()) that overrides heightRem. */
  height?: string
  active?: boolean
  /** Orientation and frame style to show the template with. */
  choice?: ShapeChoice
}

const emptySlots = (count: number) => Array.from({ length: count }, () => null)

// Draws the template with its own default frame and filter and empty photo slots.
export function TemplatePreview({ template, heightRem, height, active = true, choice = {} }: Props) {
  return (
    <div aria-hidden="true" className={`flex min-w-0 max-w-full justify-center transition-opacity ${active ? 'opacity-100' : 'opacity-50'}`}>
      <CompositionPreview
        template={shapeTemplate(template, choice)}
        slots={emptySlots(template.photoCount)}
        edits={{ ...defaultEdits, ...choice }}
        height={height ?? `${heightRem}rem`}
      />
    </div>
  )
}
