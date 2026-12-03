import * as React from 'react'
import { cn } from '@/lib/utils'

const fieldClass =
  'w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base text-foreground shadow-[0_1px_2px_#3b2a1f0a] transition-[border-color,box-shadow] outline-none placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/15 sm:text-sm'

// shadcn/ui Input. 16 px text on phones so iOS Safari does not zoom on focus.
function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return <input type={type} data-slot="input" className={cn(fieldClass, 'h-11 sm:h-10', className)} {...props} />
}

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(fieldClass, 'min-h-20 py-2', className)} {...props} />
}

function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(fieldClass, 'h-11 cursor-pointer pr-8 sm:h-10', className)} {...props} />
}

export { Input, Textarea, NativeSelect }
