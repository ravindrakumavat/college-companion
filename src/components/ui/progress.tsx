'use client'

import * as React from 'react'
import { Progress as ProgressPrimitive } from '@base-ui/react/progress'

import { cn } from '@/lib/utils'

/**
 * Sentinel progress bar: the fill animates with scaleX (GPU
 * transform, origin left) instead of width, so it never triggers
 * layout. Base UI still owns the progressbar semantics; we render
 * our own indicator because Base UI's sets an inline width.
 */
const ProgressValueContext = React.createContext<number>(0)

function Progress({
  className,
  children,
  value,
  max = 100,
  ...props
}: ProgressPrimitive.Root.Props) {
  const pct = typeof value === 'number' && max ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => {
    const raf = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <ProgressPrimitive.Root
      value={value}
      max={max}
      data-slot="progress"
      className={cn('flex flex-wrap gap-3', className)}
      {...props}
    >
      <ProgressValueContext.Provider value={mounted ? pct : 0}>
        {children}
        <ProgressTrack>
          <ProgressIndicator />
        </ProgressTrack>
      </ProgressValueContext.Provider>
    </ProgressPrimitive.Root>
  )
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn(
        'bg-muted relative flex h-1.5 w-full items-center overflow-hidden rounded-full',
        className,
      )}
      data-slot="progress-track"
      {...props}
    />
  )
}

function ProgressIndicator({ className }: { className?: string }) {
  const pct = React.useContext(ProgressValueContext)
  return (
    <div
      data-slot="progress-indicator"
      aria-hidden="true"
      className={cn(
        'h-full w-full origin-left rounded-full bg-gradient-to-r from-sky-400 to-emerald-400',
        'transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]',
        className,
      )}
      style={{ transform: `scaleX(${pct / 100})` }}
    />
  )
}

function ProgressLabel({ className, ...props }: ProgressPrimitive.Label.Props) {
  return (
    <ProgressPrimitive.Label
      className={cn('text-sm font-medium', className)}
      data-slot="progress-label"
      {...props}
    />
  )
}

function ProgressValue({ className, ...props }: ProgressPrimitive.Value.Props) {
  return (
    <ProgressPrimitive.Value
      className={cn('text-muted-foreground ml-auto text-sm tabular-nums', className)}
      data-slot="progress-value"
      {...props}
    />
  )
}

export { Progress, ProgressTrack, ProgressIndicator, ProgressLabel, ProgressValue }
