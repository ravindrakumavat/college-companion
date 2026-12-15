'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Building2, Plus } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { TenantListItem } from '@/lib/platform-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const statusStyle: Record<TenantListItem['status'], string> = {
  TRIAL:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  ACTIVE:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  SUSPENDED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function TenantListView({ tenants }: { tenants: TenantListItem[] }) {
  const router = useRouter()
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform"
        title="Colleges"
        description="Every tenant, its plan and its health — onboarding, suspension and support start here."
        actions={
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => router.push('/platform/colleges/new')}
          >
            <Plus className="h-3.5 w-3.5" /> New college
          </Button>
        }
      />

      {tenants.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No colleges yet. Create the first tenant to start onboarding.
          </p>
        </GlassCard>
      ) : (
        <GlassCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs tracking-wide uppercase">
                  <th className="px-4 py-3 font-medium">College</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 text-right font-medium">Students</th>
                  <th className="px-4 py-3 text-right font-medium">Faculty</th>
                  <th className="px-4 py-3 text-right font-medium">Storage</th>
                  <th className="px-4 py-3 font-medium">Last import</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t) => (
                  <tr key={t.id} className="hover:bg-muted border-b last:border-0">
                    <td className="px-4 py-3">
                      <Link
                        href={`/platform/colleges/${t.id}`}
                        className="text-primary flex items-center gap-2 font-medium hover:underline"
                      >
                        <Building2 className="text-muted-foreground h-4 w-4 shrink-0" />
                        {t.name}
                        {t.isDemo ? (
                          <Badge
                            variant="outline"
                            className="border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                          >
                            Demo
                          </Badge>
                        ) : null}
                      </Link>
                      <p className="text-muted-foreground mt-0.5 pl-6 text-xs">
                        {t.slug}
                        {t.domain ? ` · ${t.domain}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className={cn(statusStyle[t.status])}>
                        {t.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {t.plan ?? '—'}
                      {t.subscriptionStatus ? (
                        <span className="text-muted-foreground block text-xs">
                          {t.subscriptionStatus.toLowerCase()}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {t.studentCount}
                      {t.studentLimit !== null ? (
                        <span className="text-muted-foreground"> / {t.studentLimit}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right">{t.facultyCount}</td>
                    <td className="px-4 py-3 text-right">
                      {t.storageUsed}
                      {t.storageLimitMb !== null ? (
                        <span className="text-muted-foreground"> / {t.storageLimitMb} MB</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">{formatDate(t.lastImportAt)}</td>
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
