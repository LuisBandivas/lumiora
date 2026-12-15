import { cn } from '@/lib/utils'

/** Ephemora mark: a three-frame photostrip, tilted like one just pulled from the booth, on a rosewood tile. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('grid size-9 shrink-0 sm:size-8 place-items-center rounded-[10px] bg-primary text-primary-foreground shadow-[0_1px_0_#ffffff33_inset,0_4px_10px_-4px_color-mix(in_srgb,var(--primary)_60%,transparent)]', className)}>
      <svg viewBox="0 0 24 24" fill="none" className="size-5 -rotate-6 sm:size-[18px]" aria-hidden="true">
        <rect x="7.5" y="2.5" width="9" height="19" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
        <rect x="9.6" y="4.8" width="4.8" height="4.2" rx=".6" fill="currentColor" />
        <rect x="9.6" y="10.2" width="4.8" height="4.2" rx=".6" fill="currentColor" opacity=".7" />
        <rect x="9.6" y="15.6" width="4.8" height="3.4" rx=".6" fill="currentColor" opacity=".45" />
      </svg>
    </span>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn('font-serif text-[1.625rem] leading-none font-bold tracking-[-0.01em] text-foreground sm:text-[1.375rem] sm:font-semibold', className)}>Ephemora</span>
}
