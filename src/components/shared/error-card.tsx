// Shared presentational error card, used by both error.tsx and
// global-error.tsx so the two stay visually identical.
//
// Deliberately dependency-light: only lucide-react icons and plain
// class strings — no layout, router or design-system imports — so
// global-error.tsx (which replaces the root layout) can use it too.
// The home link is supplied by the caller as a node (error.tsx passes a
// next/link; global-error.tsx passes none), so this file never navigates
// on its own.
import type { ReactNode } from 'react'
import { RotateCcw, TriangleAlert } from 'lucide-react'

export function ErrorCard({
  title,
  message,
  digest,
  onRetry,
  homeLink,
}: {
  title: string
  message: string
  digest?: string
  onRetry?: () => void
  homeLink?: ReactNode
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 py-16 text-center">
      <span className="bg-destructive text-destructive-foreground ring-destructive flex h-12 w-12 items-center justify-center rounded-2xl ring-1">
        <TriangleAlert className="h-6 w-6" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      <p className="text-muted-foreground mt-2 max-w-md text-sm leading-relaxed sm:text-base">
        {message}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="bg-primary text-primary-foreground inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300"
          >
            <RotateCcw className="h-4 w-4" />
            Try again
          </button>
        ) : null}
        {homeLink ?? null}
      </div>
      {digest ? <p className="text-muted-foreground mt-6 text-xs">Reference: {digest}</p> : null}
    </div>
  )
}
