import * as React from 'react'
import { cn } from '@/lib/utils'

// shadcn/ui Label (native element; no Radix dependency needed).
function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return <label data-slot="label" className={cn('text-sm font-medium leading-none text-foreground', className)} {...props} />
}

export { Label }
