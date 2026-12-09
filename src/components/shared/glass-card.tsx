import * as React from 'react'

import { cn } from '@/lib/utils'

type GlassCardProps = React.HTMLAttributes<HTMLDivElement> & {
  as?: 'div' | 'section' | 'article'
  interactive?: boolean
}

/**
 * Glass surface used across the app. Subtle blur in light mode,
 * tinted navy backdrop in dark mode.
 */
export function GlassCard({
  as: Component = 'div',
  interactive = false,
  className,
  children,
  ...props
}: GlassCardProps) {
  return (
    <Component
      className={cn(
        'border-border/60 bg-card/80 supports-[backdrop-filter]:bg-card/70 ring-1 ring-black/[0.02] backdrop-blur-xl',
        'dark:bg-card/40 dark:ring-white/[0.04]',
        'rounded-2xl border shadow-sm',
        interactive &&
          'hover:border-primary/30 hover:ring-primary/10 cursor-pointer transition-all hover:shadow-md',
        className,
      )}
      {...props}
    >
      {children}
    </Component>
  )
}
