import * as React from 'react'
import { Input as InputPrimitive } from '@base-ui/react/input'

import { cn } from '@/lib/utils'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        'border-input file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring disabled:bg-input aria-invalid:border-destructive aria-invalid:ring-destructive dark:bg-input dark:disabled:bg-input dark:aria-invalid:border-destructive dark:aria-invalid:ring-destructive bg-card h-11 w-full min-w-0 rounded-[10px] border px-3.5 py-1 text-base transition-[border-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-neutral-900/15 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3 md:text-[15px] dark:focus-visible:ring-white/25',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
