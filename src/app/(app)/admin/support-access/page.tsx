import { requireCollegeAdmin } from '@/lib/auth-server'
import { listCollegeImpersonations } from '@/lib/platform-data'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

// Support access (S1): college admins can see every support session
// the platform team started in their college — who impersonated whom,
// when, why, and whether it is still active. Read-only; sessions are
// ended from the platform console or by the target user in Settings.
export default async function SupportAccessPage() {
  const ctx = await requireCollegeAdmin()
  if (!ctx) {
    return <AdminOnlyNotice />
  }
  const { items: sessions } = await listCollegeImpersonations(ctx.collegeId, 1)
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin · Settings"
        title="Support access"
        description="When the College Companion team needs to help with a problem inside your college, they sign in as one of your users for a short, logged session. Every session appears here — and the person being helped can end it from their own Settings."
      />
      {sessions.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No support sessions yet. If the platform team ever signs in to help, it will appear
            here.
          </p>
        </GlassCard>
      ) : (
        <GlassCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs tracking-wide uppercase">
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Started by</th>
                  <th className="px-4 py-3 font-medium">Started</th>
                  <th className="px-4 py-3 font-medium">Ends / ended</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} className="border-b align-top last:border-0">
                    <td className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className={cn(
                          s.status === 'ACTIVE'
                            ? 'border-emerald-500/20 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : s.status === 'EXPIRED'
                              ? 'border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                              : 'bg-muted text-muted-foreground border-border',
                        )}
                      >
                        {s.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{s.targetName}</span>
                      <span className="text-muted-foreground block text-xs">{s.targetEmail}</span>
                    </td>
                    <td className="px-4 py-3">{s.superAdminName}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {new Date(s.startedAt).toLocaleString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {s.endedAt
                        ? new Date(s.endedAt).toLocaleString('en-GB', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : new Date(s.expiresAt).toLocaleString('en-GB', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                    </td>
                    <td className="px-4 py-3">{s.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}
    </div>
  )
}
