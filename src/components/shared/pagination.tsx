'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { cn } from '@/lib/utils'

// Server-side pagination, driven by the URL (?page=N). Keeps every
// other query param (search, filters, sort) intact.
export function Pagination({ page, totalPages }: { page: number; totalPages: number }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  if (totalPages <= 1) return null

  const href = (p: number) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set('page', String(p))
    return `${pathname}?${params.toString()}`
  }

  const pages: number[] = []
  const start = Math.max(1, Math.min(page - 2, totalPages - 4))
  for (let p = start; p <= Math.min(totalPages, start + 4); p++) pages.push(p)

  return (
    <nav aria-label="Pagination" className="flex items-center justify-center gap-1.5">
      {page > 1 ? (
        <Link
          href={href(page - 1)}
          aria-label="Previous page"
          className="hover:bg-muted flex h-8 w-8 items-center justify-center rounded-lg border"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
      ) : null}
      {pages.map((p) => (
        <Link
          key={p}
          href={href(p)}
          aria-current={p === page ? 'page' : undefined}
          className={cn(
            'flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-sm font-medium',
            p === page ? 'bg-primary text-primary-foreground border-primary' : 'hover:bg-muted',
          )}
        >
          {p}
        </Link>
      ))}
      {page < totalPages ? (
        <Link
          href={href(page + 1)}
          aria-label="Next page"
          className="hover:bg-muted flex h-8 w-8 items-center justify-center rounded-lg border"
        >
          <ChevronRight className="h-4 w-4" />
        </Link>
      ) : null}
    </nav>
  )
}
