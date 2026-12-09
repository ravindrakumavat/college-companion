'use client'

import { useEffect } from 'react'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { ErrorCard } from '@/components/shared/error-card'
import './globals.css'

const jakarta = Plus_Jakarta_Sans({
  variable: '--font-sans',
  subsets: ['latin'],
  display: 'swap',
})

/**
 * Fallback for errors in the root layout itself. It replaces the root
 * layout when active, so it must define its own <html> and <body> and
 * bring its own styles and font. No error details are shown to the user.
 * The card itself is shared with error.tsx; only this shell is unique.
 */
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html lang="en" className={`${jakarta.variable} h-full antialiased`}>
      <body className="bg-background text-foreground flex min-h-full flex-col">
        <ErrorCard
          title="Something went wrong"
          message="The app ran into a problem and couldn't load. Please try again — if it keeps happening, try again in a little while."
          digest={error.digest}
          onRetry={() => unstable_retry()}
        />
      </body>
    </html>
  )
}
