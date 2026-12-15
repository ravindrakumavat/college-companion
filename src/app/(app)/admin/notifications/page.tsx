import Link from 'next/link'

import { requireCollegeAdmin } from '@/lib/auth-server'
import { prisma } from '@/lib/prisma'
import { paginate, parseEnumParam, parsePageParam } from '@/lib/student-data'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

// Notification delivery log (Phase 3, C2): every email decision for
// this college — sent, logged-instead-of-sent (no Resend key),
// failed, suppressed by preference, queued for digest — so "I never
// got the email" is answerable with data. Admin-only, read-only.

const STATUSES = ['SENT', 'LOGGED', 'FAILED', 'SUPPRESSED', 'QUEUED'] as const
const CHANNELS = ['EMAIL', 'PUSH'] as const
const PAGE_SIZE = 20

const STATUS_STYLE: Record<(typeof STATUSES)[number], string> = {
  SENT: 'border-neutral-200 dark:border-neutral-700 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  LOGGED:
    'border-neutral-200 dark:border-neutral-700 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  FAILED:
    'border-neutral-200 dark:border-neutral-700 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  SUPPRESSED: 'bg-muted text-muted-foreground border-border',
  QUEUED:
    'border-neutral-200 dark:border-neutral-700 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
}

// Server-rendered times pin Asia/Kolkata (support-access lesson).
function formatDateTime(date: Date): string {
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  })
}

type SearchParams = Promise<{ status?: string; channel?: string; page?: string }>

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const ctx = await requireCollegeAdmin()
  if (!ctx) {
    return <AdminOnlyNotice />
  }
  const sp = await searchParams
  const status = parseEnumParam(sp.status, STATUSES, undefined)
  const channel = parseEnumParam(sp.channel, CHANNELS, undefined)
  const where = {
    collegeId: ctx.collegeId,
    ...(status ? { status } : {}),
    ...(channel ? { channel } : {}),
  }
  const total = await prisma.notificationDelivery.count({ where })
  const { totalPages, safePage, skip, take } = paginate(total, parsePageParam(sp.page), PAGE_SIZE)
  const rows = await prisma.notificationDelivery.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    skip,
    take,
    select: {
      id: true,
      channel: true,
      event: true,
      title: true,
      status: true,
      reason: true,
      createdAt: true,
      user: { select: { name: true, email: true } },
    },
  })

  const filterHref = (next: { status?: string; channel?: string }) => {
    const params = new URLSearchParams()
    const s = next.status ?? status
    const c = next.channel ?? channel
    if (s) params.set('status', s)
    if (c) params.set('channel', c)
    const query = params.toString()
    return query ? `/admin/notifications?${query}` : '/admin/notifications'
  }
  const chip = (active: boolean) =>
    cn(
      'rounded-full border px-3 py-1 text-xs font-medium',
      active ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground',
    )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin · Notifications"
        title="Delivery log"
        description="Every notification email decision for your college — sent, logged, failed, suppressed by preference, or queued for the daily digest."
      />
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/admin/notifications" className={chip(!status && !channel)}>
          All
        </Link>
        {STATUSES.map((s) => (
          <Link key={s} href={filterHref({ status: s })} className={chip(status === s)}>
            {s}
          </Link>
        ))}
        {CHANNELS.map((c) => (
          <Link key={c} href={filterHref({ channel: c })} className={chip(channel === c)}>
            {c}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No deliveries match this filter yet. Email decisions appear here as notifications are
            generated.
          </p>
        </GlassCard>
      ) : (
        <GlassCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs tracking-wide uppercase">
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Recipient</th>
                  <th className="px-4 py-3 font-medium">Notification</th>
                  <th className="px-4 py-3 font-medium">When</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b align-top last:border-0">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge variant="outline" className={STATUS_STYLE[row.status]}>
                        {row.status}
                      </Badge>
                      <span className="text-muted-foreground block text-xs">
                        {row.channel}
                        {row.event ? ` · ${row.event}` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{row.user.name}</span>
                      <span className="text-muted-foreground block text-xs">{row.user.email}</span>
                    </td>
                    <td className="px-4 py-3">
                      {row.title}
                      {row.reason ? (
                        <span className="text-muted-foreground block text-xs">{row.reason}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(row.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}
      {totalPages > 1 ? (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {safePage} of {totalPages} · {total} deliveries
          </span>
          <span className="flex gap-2">
            {safePage > 1 ? (
              <Link
                href={`${filterHref({})}${filterHref({}).includes('?') ? '&' : '?'}page=${safePage - 1}`}
                className={chip(false)}
              >
                Previous
              </Link>
            ) : null}
            {safePage < totalPages ? (
              <Link
                href={`${filterHref({})}${filterHref({}).includes('?') ? '&' : '?'}page=${safePage + 1}`}
                className={chip(false)}
              >
                Next
              </Link>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  )
}
