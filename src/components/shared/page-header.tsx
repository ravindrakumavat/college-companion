import * as React from 'react'

import { cn } from '@/lib/utils'

type PageHeaderProps = {
  title: string
  description?: string
  actions?: React.ReactNode
  eyebrow?: React.ReactNode
  className?: string
}

export function PageHeader({ title, description, actions, eyebrow, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="space-y-1.5">
        {eyebrow ? <div className="cal-eyebrow">{eyebrow}</div> : null}
        <h1 className="text-[30px] leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[36px]">
          {title}
        </h1>
        {description ? (
          <p className="text-muted-foreground max-w-2xl text-base sm:text-[17px]">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}
