import { motion } from 'motion/react'
import { LuCheck } from 'react-icons/lu'
import { cn } from '@/lib/utils'
import { stepIndex, steps, type JourneyStep } from '../journey'

interface Props {
  current: JourneyStep
  onNavigate: (step: JourneyStep) => void
}

// Earlier steps are reachable so progress is preserved when moving backward.
export function StepIndicator({ current, onNavigate }: Props) {
  const currentIndex = stepIndex(current)
  return (
    <nav aria-label="Progress" className="w-full border-b border-border/70 bg-card/60">
      <div className="mx-auto w-full max-w-6xl px-4 py-2.5 sm:px-6">
        <p className="mb-2 text-sm font-medium text-foreground min-[700px]:hidden">
          <span className="text-primary">Step {currentIndex + 1} of {steps.length}</span>
          <span aria-hidden="true" className="px-2 text-muted-foreground">·</span>
          {steps[currentIndex].label}
        </p>
        <ol className="grid grid-cols-5 gap-1 lg:gap-2">
          {steps.map((step, i) => {
            const done = i < currentIndex
            const active = i === currentIndex
            return (
              <li key={step.id} className="min-w-0">
                <button
                  type="button"
                  disabled={i > currentIndex}
                  onClick={() => onNavigate(step.id)}
                  aria-current={active ? 'step' : undefined}
                  aria-label={`${step.label}, ${active ? 'current step' : done ? 'completed' : 'upcoming'}`}
                  className={cn(
                    'flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full px-1 text-sm transition-colors disabled:cursor-default min-[700px]:justify-start min-[700px]:px-2 lg:px-3',
                    active ? 'font-semibold text-foreground' : done ? 'font-medium text-foreground hover:bg-accent' : 'text-muted-foreground',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums transition-colors',
                      active ? 'bg-primary text-primary-foreground shadow-[0_4px_10px_-4px_color-mix(in_srgb,var(--primary)_66%,transparent)]' : done ? 'bg-sage/15 text-sage' : 'bg-card text-muted-foreground ring-1 ring-inset ring-border',
                    )}
                  >
                    {done ? <LuCheck className="size-3.5" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="sr-only truncate min-[700px]:not-sr-only">{step.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
        <div aria-hidden="true" className="mt-2 h-[3px] overflow-hidden rounded-full bg-border/70">
          <motion.div
            className="h-full rounded-full bg-primary"
            initial={false}
            animate={{ width: `${((currentIndex + 1) / steps.length) * 100}%` }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          />
        </div>
      </div>
    </nav>
  )
}
