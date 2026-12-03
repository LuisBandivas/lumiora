import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { navigateTabs } from './tabNavigation'

export interface SegmentedTab<T extends string> {
  id: T
  label: ReactNode
  icon?: ReactNode
}

interface Props<T extends string> {
  label: string
  tabs: SegmentedTab<T>[]
  value: T
  onChange: (id: T) => void
  /** Prefix for tab and panel ids: tabs are `${idPrefix}-${id}`. */
  idPrefix: string
  /** One shared panel id, or one panel per tab (`${panelPrefix}-${id}`). */
  panelId?: string
  panelPrefix?: string
  className?: string
  size?: 'default' | 'sm'
}

// shadcn/ui Tabs styling over native ARIA tabs: one tab stop, arrow keys and Home/End move and activate.
export function SegmentedTabs<T extends string>({ label, tabs, value, onChange, idPrefix, panelId, panelPrefix, className, size = 'default' }: Props<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={navigateTabs}
      className={cn('inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-secondary p-1 [scrollbar-width:none]', className)}
    >
      {tabs.map((tab) => {
        const selected = tab.id === value
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${idPrefix}-${tab.id}`}
            aria-selected={selected}
            aria-controls={panelPrefix ? `${panelPrefix}-${tab.id}` : panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full px-4 font-medium whitespace-nowrap transition-[color,background-color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35 [&_svg]:size-4',
              size === 'sm' ? 'h-9 text-[0.8125rem]' : 'h-10 text-sm',
              selected
                ? 'bg-card text-foreground shadow-[0_1px_2px_#3b2a1f14,0_2px_8px_-2px_#3b2a1f1a]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.icon}
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
