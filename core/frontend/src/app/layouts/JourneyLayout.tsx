import type { ComponentProps, ReactNode } from 'react'
import { LuArrowLeft, LuArrowRight } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface IntroProps {
  id: string
  step: number
  title: ReactNode
  description?: ReactNode
  aside?: ReactNode
  className?: string
}

/** Left-aligned screen heading shared by the five journey steps. The h1 receives focus on step change. */
export function JourneyIntro({ id, step, title, description, aside, className }: IntroProps) {
  return (
    <div className={cn('mx-auto flex w-full max-w-6xl flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-6 sm:px-6 sm:pt-10', className)}>
      <div className="min-w-0">
        {/* Below 700px the progress bar already names the step, so the eyebrow is not repeated. */}
        <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-primary uppercase max-[699px]:hidden">Step {step} of 5</p>
        <h1 id={id} className="text-[2rem] leading-[1.05] text-foreground sm:text-[2.75rem]">{title}</h1>
        {description && <p className="mt-2 max-w-xl text-[0.9375rem] leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {aside}
    </div>
  )
}

interface BarProps {
  onBack?: () => void
  backLabel?: string
  children: ReactNode
  /** Shown beside the actions on wider screens, e.g. a privacy note. */
  note?: ReactNode
}

/**
 * Wizard action bar: Back on the left, the forward action on the right. Sticky at the bottom on every screen
 * size so the next step is always within reach; the page keeps bottom padding so content is never hidden.
 */
export function JourneyActionBar({ onBack, backLabel = 'Back', children, note }: BarProps) {
  return (
    <div className="sticky bottom-[var(--bottom-nav-h)] z-20 mt-8 border-t border-border bg-background/85 backdrop-blur-md supports-backdrop-filter:bg-background/70">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
        {onBack && (
          <Button variant="ghost" onClick={onBack} aria-label={backLabel} className="h-11 px-3 sm:px-4">
            <LuArrowLeft aria-hidden="true" />
            <span className="hidden sm:inline">{backLabel}</span>
          </Button>
        )}
        {note && <p className="hidden flex-1 text-center text-xs text-muted-foreground md:block">{note}</p>}
        <div className="ml-auto flex min-w-0 flex-1 justify-end gap-2 sm:flex-none">{children}</div>
      </div>
    </div>
  )
}

/** The forward action inside a JourneyActionBar. */
export function ContinueButton({ children, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button size="lg" className="w-full min-w-0 sm:w-auto sm:min-w-48" {...props}>
      <span className="truncate">{children}</span>
      <LuArrowRight aria-hidden="true" />
    </Button>
  )
}
