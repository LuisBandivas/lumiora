import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface Choice {
  id: string
  label: string
  swatch?: ReactNode
}

interface Props {
  legend: string
  name: string
  value: string
  choices: Choice[]
  onChange: (id: string) => void
  className?: string
}

// Native radio inputs, so keyboard and screen reader behavior come from the browser.
// Styled as shadcn/ui toggle chips: the checked chip gets an ink ring.
export function ChoiceGroup({ legend, name, value, choices, onChange, className }: Props) {
  return (
    <fieldset className={cn('m-0 min-w-0 border-0 p-0', className)}>
      <legend className="mb-2.5 p-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <label key={choice.id} className="relative cursor-pointer">
            {/* The invisible input covers the whole chip so focus scrolling reveals all of it. */}
            <input
              type="radio"
              name={name}
              value={choice.id}
              checked={choice.id === value}
              onChange={() => onChange(choice.id)}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span className="flex h-9 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-sm text-foreground transition-[border-color,box-shadow] hover:border-input peer-checked:border-foreground peer-checked:font-medium peer-checked:shadow-[0_0_0_1px_var(--foreground)] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/35 pointer-coarse:h-11">
              {choice.swatch}
              {choice.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
