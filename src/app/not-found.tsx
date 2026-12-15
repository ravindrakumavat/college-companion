import Link from 'next/link'
import { Home, SearchX } from 'lucide-react'

// Note: the root not-found file does not support a `metadata` export in
// this Next.js version (only global-not-found does) — the page inherits
// the root layout metadata instead.

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 py-16 text-center">
      <span className="bg-muted text-primary ring-ring flex h-12 w-12 items-center justify-center rounded-2xl ring-1">
        <SearchX className="h-6 w-6" />
      </span>
      <p className="text-muted-foreground mt-5 text-sm font-semibold tracking-widest uppercase">
        404
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
        This page doesn&apos;t exist
      </h1>
      <p className="text-muted-foreground mt-2 max-w-md text-sm leading-relaxed sm:text-base">
        The link may be mistyped, or the page may have moved. Check the address, or start again from
        home.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="bg-primary text-primary-foreground inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium shadow-sm transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300"
        >
          <Home className="h-4 w-4" />
          Back to home
        </Link>
        <Link
          href="/dashboard"
          className="border-border bg-background hover:bg-muted inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors"
        >
          Go to dashboard
        </Link>
      </div>
    </div>
  )
}
