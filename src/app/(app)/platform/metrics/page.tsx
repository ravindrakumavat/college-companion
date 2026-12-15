import Link from 'next/link'

import { requireAuth } from '@/lib/auth-server'
import { listPilotMetrics } from '@/lib/pilot-metrics-data'
import { PlatformOnlyNotice } from '@/components/shared/platform-only-notice'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Badge } from '@/components/ui/badge'

// Pilot metrics (Phase 6, F2): the four success metrics agreed in
// the pilot proposal, computed from real data per college.
// Definitions are printed on the page — a number without its
// denominator is marketing, not measurement.
export default async function PlatformMetricsPage() {
  const ctx = await requireAuth('/platform/metrics')
  if (!ctx.roles.includes('SUPER_ADMIN') || ctx.collegeId !== null || ctx.impersonation) {
    return <PlatformOnlyNotice />
  }
  const colleges = await listPilotMetrics()

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform"
        title="Pilot metrics"
        description="The four pilot success metrics, from real data. “Not enough data yet” is an honest answer — it means the denominator is empty, not that the value is zero."
      />

      <GlassCard className="space-y-2 p-5 text-sm leading-relaxed">
        <p className="font-medium">How each number is defined</p>
        <ul className="text-muted-foreground list-disc space-y-1 pl-5">
          <li>
            <strong className="text-foreground">Attendance-marking adoption (30 days):</strong>{' '}
            scheduled lecture occurrences from published timetable slots (subject slots, Mon–Sat,
            college holidays excluded) that have a matching attendance session (same subject,
            section and date), divided by all scheduled occurrences.
          </li>
          <li>
            <strong className="text-foreground">Weekly active students:</strong> distinct students
            with a submission, complaint, AI companion request or notification read in the last 7
            days, divided by all students.
          </li>
          <li>
            <strong className="text-foreground">Complaint resolution:</strong> median hours from
            filed to first resolved, over resolved/closed complaints.
          </li>
          <li>
            <strong className="text-foreground">Requests per 100 users (30 days):</strong> feature
            requests logged, per 100 active users. A proxy until a real support-ticket system exists
            — labelled as such in the pilot log.
          </li>
        </ul>
      </GlassCard>

      {colleges.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm">No colleges yet.</p>
        </GlassCard>
      ) : (
        colleges.map((c) => (
          <GlassCard key={c.collegeId} className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/platform/colleges/${c.collegeId}`}
                className="font-medium hover:underline"
              >
                {c.collegeName}
              </Link>
              {c.isDemo ? <Badge variant="outline">Demo data</Badge> : null}
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground text-sm">Attendance adoption</dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {c.adoption.percent === null ? '—' : `${c.adoption.percent}%`}
                </dd>
                <dd className="text-muted-foreground text-sm">
                  {c.adoption.scheduled === 0
                    ? 'No scheduled lectures in 30 days'
                    : `${c.adoption.marked} of ${c.adoption.scheduled} scheduled lectures marked`}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">Weekly active students</dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {c.weeklyActive.percent === null ? '—' : `${c.weeklyActive.percent}%`}
                </dd>
                <dd className="text-muted-foreground text-sm">
                  {c.weeklyActive.total === 0
                    ? 'No students yet'
                    : `${c.weeklyActive.active} of ${c.weeklyActive.total} students active in 7 days`}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">Complaint resolution</dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {c.complaints.medianHours === null ? '—' : `${c.complaints.medianHours}h`}
                </dd>
                <dd className="text-muted-foreground text-sm">
                  {c.complaints.resolvedCount === 0
                    ? 'No resolved complaints yet'
                    : `Median over ${c.complaints.resolvedCount} resolved · ${c.complaints.openCount} open`}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">Requests / 100 users</dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {c.requestsPer100 === null ? '—' : c.requestsPer100}
                </dd>
                <dd className="text-muted-foreground text-sm">
                  {c.requests30d} feature requests in 30 days · {c.activeUsers} active users
                </dd>
              </div>
            </dl>
          </GlassCard>
        ))
      )}
    </div>
  )
}
