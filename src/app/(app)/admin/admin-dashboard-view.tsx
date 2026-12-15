import Link from 'next/link'
import { BookOpen, CalendarRange, GraduationCap, HardDrive, Inbox, Users } from 'lucide-react'

import type { AdminDashboardData } from '@/lib/admin-data'
import { setupProgress, type SetupStep } from '@/lib/onboarding'
import { formatBytes } from '@/lib/utils'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

const IMPORT_STATUS_STYLE: Record<string, string> = {
  COMPLETED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  FAILED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  PENDING:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

const COLLEGE_STATUS_STYLE: Record<string, string> = {
  ACTIVE:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  TRIAL:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  SUSPENDED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

// Admin dashboard (Phase 2, A1). A server component — nothing here
// is interactive except links, so there is no client state to keep.
export function AdminDashboardView({
  data,
  setupSteps,
}: {
  data: AdminDashboardData
  setupSteps: SetupStep[]
}) {
  const setup = setupProgress(setupSteps)
  const nextStep = setupSteps.find((step) => !step.done)
  const storagePct =
    data.storage.quotaBytes > 0
      ? Math.min(100, Math.round((data.storage.usedBytes / data.storage.quotaBytes) * 100))
      : 0
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title={data.collegeName}
        description="Your college at a glance — counts, pending work, storage and subscription."
        actions={
          <>
            <Link
              href="/admin/structure"
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
            >
              Manage structure
            </Link>
            <Link href="/admin/import" className={buttonVariants({ size: 'sm' })}>
              Import from CSV
            </Link>
          </>
        }
      />

      {!setup.complete ? (
        <GlassCard className="space-y-3 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight">Finish setting up</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                {setup.done} of {setup.total} steps done
                {nextStep ? ` — next: ${nextStep.title.toLowerCase()}.` : '.'}
              </p>
            </div>
            <Link href="/admin/setup" className={buttonVariants({ size: 'sm' })}>
              Open setup checklist
            </Link>
          </div>
          <Progress value={(setup.done / setup.total) * 100} />
        </GlassCard>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard
          label="Students"
          value={data.counts.students}
          icon={<GraduationCap className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Faculty"
          value={data.counts.faculty}
          icon={<Users className="h-5 w-5" />}
          accent="cyan"
        />
        <StatCard
          label="Subjects"
          value={data.counts.subjects}
          icon={<BookOpen className="h-5 w-5" />}
          accent="ink"
          hint={data.subjectsTermName ? `In ${data.subjectsTermName}` : 'No active term'}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard className="space-y-4 p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold tracking-tight">Active term</h2>
            <Badge variant="outline" className={COLLEGE_STATUS_STYLE[data.collegeStatus] ?? ''}>
              {data.collegeStatus}
            </Badge>
          </div>
          {data.activeTerm ? (
            <div className="space-y-1.5">
              <p className="flex items-center gap-2 text-sm font-medium">
                <CalendarRange className="text-muted-foreground h-4 w-4" />
                {data.activeTerm.name}
              </p>
              <p className="text-muted-foreground text-sm">
                {formatDate(data.activeTerm.startDate)} — {formatDate(data.activeTerm.endDate)}
              </p>
              <p className="text-muted-foreground text-xs">
                Terms, subjects and assignments live under Structure.
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm leading-relaxed">
              No active term yet. Create and activate one under Structure — students and faculty see
              nothing until a term is active.
            </p>
          )}
          <Link href="/admin/structure" className="text-primary inline-block text-sm font-medium">
            Manage structure →
          </Link>
        </GlassCard>

        <GlassCard className="space-y-4 p-6">
          <h2 className="text-base font-semibold tracking-tight">Subscription</h2>
          {data.subscription ? (
            <div className="space-y-1.5 text-sm">
              <p>
                <span className="font-medium">{data.subscription.plan}</span>
                {' · '}
                <span className="text-muted-foreground">{data.subscription.status}</span>
              </p>
              {data.subscription.currentPeriodEnd ? (
                <p className="text-muted-foreground">
                  Current period ends {formatDate(data.subscription.currentPeriodEnd)}
                </p>
              ) : null}
              {data.subscription.studentLimit !== null ? (
                <p className="text-muted-foreground">
                  Student limit {data.subscription.studentLimit}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm leading-relaxed">
              No subscription record for this college yet.
            </p>
          )}
        </GlassCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard className="space-y-4 p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold tracking-tight">Pending work</h2>
            <Badge variant="outline">
              {data.unassignedComplaintCount} unassigned
              {data.unassignedComplaintCount === 1 ? ' complaint' : ' complaints'}
            </Badge>
          </div>
          {data.unassignedComplaints.length === 0 ? (
            <p className="text-muted-foreground flex items-center gap-2 text-sm">
              <Inbox className="h-4 w-4" /> No unassigned complaints.
            </p>
          ) : (
            <ul className="divide-border divide-y">
              {data.unassignedComplaints.map((c) => (
                <li key={c.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{c.complaintNumber}</span>
                    {' — '}
                    <span className="truncate">{c.subject}</span>
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {c.category} · {formatDateTime(c.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <GlassCard className="space-y-4 p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <HardDrive className="text-muted-foreground h-4 w-4" /> File storage
            </h2>
            <span className="text-muted-foreground text-xs">
              {formatBytes(data.storage.usedBytes)} of {formatBytes(data.storage.quotaBytes)}
            </span>
          </div>
          <Progress value={storagePct} />
          <p className="text-muted-foreground text-xs">{storagePct}% of the college quota used.</p>
          <div className="border-border flex items-center justify-between gap-3 border-t pt-4">
            <h3 className="text-sm font-semibold">Recent imports</h3>
            <Link href="/admin/import" className="text-primary text-sm font-medium">
              Import →
            </Link>
          </div>
          {data.recentImports.length === 0 ? (
            <p className="text-muted-foreground text-sm">No imports yet.</p>
          ) : (
            <ul className="divide-border divide-y">
              {data.recentImports.map((j) => (
                <li key={j.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{j.type}</span>
                    {' — '}
                    <span className="text-muted-foreground">{j.fileName}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-muted-foreground text-xs">
                      {j.successRows}/{j.totalRows} ok
                      {j.errorRows > 0 ? ` · ${j.errorRows} errors` : ''}
                    </span>
                    <Badge variant="outline" className={IMPORT_STATUS_STYLE[j.status] ?? ''}>
                      {j.status}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
