import { AlertTriangle } from 'lucide-react'
import Link from 'next/link'

// Subscription banner (Phase 5, E1). Server-rendered from the
// effective subscription status: PAST_DUE warns inside the grace
// window, LAPSED/CANCELLED explains read-only. Data is never
// deleted in either state — the copy says so plainly.
export function SubscriptionBanner({
  status,
  isAdmin,
}: {
  status: 'PAST_DUE' | 'LAPSED' | 'CANCELLED'
  isAdmin: boolean
}) {
  const readOnly = status !== 'PAST_DUE'
  return (
    <div
      role="alert"
      className={
        readOnly
          ? 'flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-red-500/40 bg-red-500 px-4 py-2.5 text-red-50 sm:px-6'
          : 'flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-amber-500/40 bg-amber-500 px-4 py-2.5 text-amber-950 sm:px-6'
      }
    >
      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>
          {readOnly
            ? 'Your college subscription has lapsed — College Companion is read-only. Your data is safe and exports still work.'
            : 'Your college subscription payment is overdue. Please renew soon to avoid read-only mode.'}
        </span>
      </span>
      {isAdmin ? (
        <Link
          href="/admin/billing"
          className="shrink-0 rounded-md bg-black/20 px-3 py-1 text-sm font-semibold underline-offset-2 hover:underline"
        >
          Billing
        </Link>
      ) : null}
    </div>
  )
}
