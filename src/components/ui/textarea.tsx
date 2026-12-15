import * as React from 'react'

import { cn } from '@/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring disabled:bg-input aria-invalid:border-destructive aria-invalid:ring-destructive dark:bg-input dark:disabled:bg-input dark:aria-invalid:border-destructive dark:aria-invalid:ring-destructive bg-card flex field-sizing-content min-h-24 w-full rounded-[10px] border px-3.5 py-3 text-base transition-colors outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/15 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3 md:text-[15px] dark:focus-visible:ring-white/25',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
