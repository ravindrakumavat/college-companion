'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { Home } from 'lucide-react'
import { ErrorCard } from '@/components/shared/error-card'

export default function Error({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => {
    // Log the error for server-side diagnosis. Nothing from the error
    // object is shown to the user — see the generic message below.
    console.error(error)
  }, [error])

  return (
    <ErrorCard
      title="Something went wrong"
      message="This page ran into a problem and couldn't load. It's usually temporary — try again, or head back home."
      digest={error.digest}
      onRetry={() => unstable_retry()}
      homeLink={
        <Link
          href="/"
          className="border-border bg-background hover:bg-muted inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors"
        >
          <Home className="h-4 w-4" />
          Back to home
        </Link>
      }
    />
  )
}
