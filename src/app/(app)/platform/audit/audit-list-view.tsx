'use client'

import { cn } from '@/lib/utils'
import type { PlatformAuditItem, TenantListItem } from '@/lib/platform-data'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Pagination } from '@/components/shared/pagination'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AuditListView({
  data,
  tenants,
  actions,
  filters,
}: {
  data: { items: PlatformAuditItem[]; total: number; totalPages: number; page: number }
  tenants: TenantListItem[]
  actions: string[]
  filters: { collegeId: string; action: string }
}) {
  const { pushParams } = useFilterParams('')

  const setFilter = (key: 'collegeId' | 'action', value: string) => {
    pushParams({ [key]: value, page: '1' })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform"
        title="Audit log"
        description="Every action across all colleges — who, what and when. Entries made during a support session are marked impersonation."
      />

      <div className="flex flex-wrap gap-3">
        <Select
          value={filters.collegeId || 'all'}
          onValueChange={(v) => setFilter('collegeId', v === 'all' || v === null ? '' : v)}
          items={[
            { value: 'all', label: 'All colleges' },
            ...tenants.map((t) => ({ value: t.id, label: t.name })),
          ]}
        >
          <SelectTrigger className="w-56">
            <SelectValue placeholder="All colleges" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All colleges</SelectItem>
            {tenants.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filters.action || 'all'}
          onValueChange={(v) => setFilter('action', v === 'all' || v === null ? '' : v)}
          items={[
            { value: 'all', label: 'All actions' },
            ...actions.map((a) => ({ value: a, label: a })),
          ]}
        >
          <SelectTrigger className="w-56">
            <SelectValue placeholder="All actions" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actions</SelectItem>
            {actions.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {data.items.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">No audit entries match these filters.</p>
        </GlassCard>
      ) : (
        <GlassCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs tracking-wide uppercase">
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">College</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-muted border-b align-top last:border-0">
                    <td className="px-4 py-3 whitespace-nowrap">
                      {formatDateTime(item.createdAt)}
                    </td>
                    <td className="px-4 py-3">{item.collegeName}</td>
                    <td className="px-4 py-3">
                      {item.actorName}
                      {item.impersonatedBy ? (
                        <Badge
                          variant="outline"
                          className={cn(
                            'ml-2 border-neutral-200 bg-neutral-500 text-neutral-700 dark:border-neutral-700 dark:text-neutral-400',
                          )}
                        >
                          impersonation
                        </Badge>
                      ) : null}
                      {item.impersonatedBy ? (
                        <span className="text-muted-foreground block text-xs">
                          by {item.impersonatedBy}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{item.action}</td>
                    <td className="px-4 py-3">
                      {item.entityType ? `${item.entityType} ${item.entityId ?? ''}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} totalPages={data.totalPages} />
        </GlassCard>
      )}
    </div>
  )
}
