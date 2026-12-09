'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

// ONE place for the list-filter URL plumbing every student list view
// shares: patching query params (which resets nothing else) and the
// 350 ms debounced search that re-queries the server as you type.
// Views that have no search box (notifications) only use pushParams —
// the debounce stays inert because the query never changes.
export function useFilterParams(serverQuery: string) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [q, setQ] = useState(serverQuery)

  // The debounce timeout closes over the params from the render when
  // `q` changed, so a filter change inside the 350 ms window would be
  // dropped. Keep the latest params in a ref and read from it.
  const searchParamsRef = useRef(searchParams)
  useEffect(() => {
    searchParamsRef.current = searchParams
  }, [searchParams])

  const pushParams = (patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams(searchParamsRef.current.toString())
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) params.delete(k)
      else params.set(k, v)
    }
    router.push(`${pathname}?${params.toString()}`)
  }

  // Debounced search: typing updates the URL, the server re-queries.
  useEffect(() => {
    if (q === serverQuery) return
    const t = setTimeout(() => pushParams({ q: q.trim() || undefined, page: '1' }), 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  return { q, setQ, pushParams }
}
