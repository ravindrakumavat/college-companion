import * as React from 'react'

import { cn } from '@/lib/utils'

type GlassCardProps = React.HTMLAttributes<HTMLDivElement> & {
  as?: 'div' | 'section' | 'article'
  interactive?: boolean
}

/**
 * Card surface used across the app. Sentinel theme (2026-12-15):
 * solid white card, hairline border, subtle shadow — no glass.
 * Name kept so every existing caller restyles in place.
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
        'bg-card text-card-foreground border-border rounded-2xl border',
        'shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
        interactive &&
          'hover:border-foreground/20 cursor-pointer transition-[transform,border-color] duration-150 hover:-translate-y-0.5',
        className,
      )}
      {...props}
    >
      {children}
    </Component>
  )
}
