import { requireCollegeAdmin } from '@/lib/auth-server'
import { prisma } from '@/lib/prisma'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { DataRequestActions } from './data-request-actions'

// Data requests (Phase 4, D3): DPDP export/deletion workflow for
// this college. Deletion requests wait here for an admin decision;
// exports are self-serve and listed for the record. Tenant-scoped —
// the platform super-admin has no access to this page or the
// decision action.

const STATUS_STYLE: Record<string, string> = {
  PENDING:
    'border-neutral-200 dark:border-neutral-700 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  FULFILLED:
    'border-neutral-200 dark:border-neutral-700 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  REJECTED:
    'border-neutral-200 dark:border-neutral-700 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
}

function formatDateTime(date: Date): string {
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  })
}

export default async function AdminDataRequestsPage() {
  const ctx = await requireCollegeAdmin()
  if (!ctx) {
    return <AdminOnlyNotice />
  }

  const rows = await prisma.dataRequest.findMany({
    where: { collegeId: ctx.collegeId },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 100,
    select: {
      id: true,
      type: true,
      status: true,
      reason: true,
      decisionReason: true,
      createdAt: true,
      decidedAt: true,
      user: { select: { name: true, email: true, rollNumber: true } },
      decidedBy: { select: { name: true } },
    },
  })
  const pending = rows.filter((r) => r.status === 'PENDING' && r.type === 'DELETE')

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Data requests"
        description="Export and deletion requests from your college's users. Fulfilling a deletion anonymises the account and revokes sign-in; academic records are preserved without identity."
      />

      <GlassCard className="divide-border divide-y px-5 py-2 sm:px-6">
        {rows.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            No data requests yet. Exports and deletion requests from Settings will appear here.
          </p>
        ) : (
          rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {row.user.name}
                  <Badge variant="outline" className={cn(STATUS_STYLE[row.status])}>
                    {row.type === 'EXPORT' ? 'Export' : 'Deletion'} · {row.status.toLowerCase()}
                  </Badge>
                </p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {row.user.email}
                  {row.user.rollNumber ? ` · ${row.user.rollNumber}` : ''} · requested{' '}
                  {formatDateTime(row.createdAt)}
                  {row.decidedAt
                    ? ` · decided ${formatDateTime(row.decidedAt)}${row.decidedBy ? ` by ${row.decidedBy.name}` : ''}`
                    : ''}
                </p>
                {row.reason ? (
                  <p className="text-muted-foreground mt-1 text-xs">Requester note: {row.reason}</p>
                ) : null}
                {row.decisionReason ? (
                  <p className="text-muted-foreground mt-1 text-xs">
                    Decision reason: {row.decisionReason}
                  </p>
                ) : null}
              </div>
              {row.status === 'PENDING' && row.type === 'DELETE' ? (
                <DataRequestActions requestId={row.id} userLabel={row.user.name} />
              ) : null}
            </div>
          ))
        )}
      </GlassCard>

      {pending.length > 0 ? (
        <p className="text-muted-foreground text-xs">
          {pending.length} deletion request{pending.length === 1 ? '' : 's'} awaiting review.
          Respond within 30 days; the requester sees the outcome in Settings.
        </p>
      ) : null}
    </div>
  )
}
