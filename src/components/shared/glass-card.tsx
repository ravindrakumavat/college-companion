import * as React from 'react'

import { cn } from '@/lib/utils'

type GlassCardProps = React.HTMLAttributes<HTMLDivElement> & {
  as?: 'div' | 'section' | 'article'
  interactive?: boolean
}

/**
 * Card surface used across the app. Cal richness pass: white card
 * on #FAFAFA canvas, hairline border + multi-layer soft shadow,
 * fluid hover lift on interactive cards. No glass.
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
        'bg-card text-card-foreground border-border shadow-card rounded-2xl border',
        interactive &&
          'hover:shadow-card-hover cursor-pointer transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-px hover:border-neutral-300 dark:hover:border-neutral-600',
        className,
      )}
      {...props}
    >
      {children}
    </Component>
  )
}
