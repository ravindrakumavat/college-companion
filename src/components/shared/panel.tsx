import * as React from 'react'

import { cn } from '@/lib/utils'

type PanelProps = React.HTMLAttributes<HTMLDivElement> & {
  as?: 'div' | 'section' | 'article'
  interactive?: boolean
}

/**
 * Flat editorial surface used across the app. Solid card colour,
 * solid border, no blur, no gradient, no glass — the old GlassCard
 * was renamed when the theme went editorial (black + cream + camel).
 */
export function Panel({
  as: Component = 'div',
  interactive = false,
  className,
  children,
  ...props
}: PanelProps) {
  return (
    <Component
      className={cn(
        'bg-card rounded-xl border shadow-none',
        interactive && 'hover:border-primary/40 cursor-pointer transition-colors',
        className,
      )}
      {...props}
    >
      {children}
    </Component>
  )
}
