'use client'

import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ClipboardList, Filter, Plus, Search } from 'lucide-react'

import { cn, formatWallClockDate } from '@/lib/utils'
import type { FacultyAssignmentListItem } from '@/lib/faculty-data'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Pagination } from '@/components/shared/pagination'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { AssignmentStatusActions } from './assignment-status-actions'

const STATUS_FILTERS = [
  { label: 'All', key: 'all' },
  { label: 'Draft', key: 'DRAFT' },
  { label: 'Published', key: 'PUBLISHED' },
  { label: 'Closed', key: 'CLOSED' },
] as const

type StatusKey = (typeof STATUS_FILTERS)[number]['key']

const statusStyle: Record<FacultyAssignmentListItem['status'], string> = {
  DRAFT: 'bg-muted text-muted-foreground border-border',
  PUBLISHED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  CLOSED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

export function FacultyAssignmentsListView({
  data,
  canCreate,
  termName,
  filters,
}: {
  data: {
    items: FacultyAssignmentListItem[]
    total: number
    totalPages: number
    page: number
  }
  canCreate: boolean
  termName: string
  filters: { q: string; status: StatusKey }
}) {
  const router = useRouter()
  const { q, setQ, pushParams } = useFilterParams(filters.q)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty"
        title="Assignments"
        description={`Your assignments for ${termName} — drafts, published work and closed work, with submission counts.`}
        actions={
          canCreate ? (
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => router.push('/faculty/assignments/new')}
            >
              <Plus className="h-3.5 w-3.5" /> New assignment
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title or subject"
            aria-label="Search title or subject"
            className="pl-9"
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            <Filter className="h-3.5 w-3.5" />
            {STATUS_FILTERS.find((f) => f.key === filters.status)?.label ?? 'All'}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Show</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={filters.status}
              onValueChange={(v) => pushParams({ status: v === 'all' ? undefined : v, page: '1' })}
            >
              {STATUS_FILTERS.map((f) => (
                <DropdownMenuRadioItem key={f.key} value={f.key}>
                  {f.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {data.items.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            {canCreate
              ? 'No assignments match. Create your first one — it stays a draft until you publish it.'
              : 'No assignments here yet. When your college admin assigns you classes, your assignments will show up here.'}
          </p>
        </GlassCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.items.map((a, i) => (
            <motion.div
              key={a.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: i * 0.04 }}
            >
              <GlassCard interactive className="flex h-full flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      {a.subjectCode} · Section {a.sectionName ?? '—'} · Due{' '}
                      {formatWallClockDate(a.dueDate)}
                      {a.totalMarks !== null ? ` · ${a.totalMarks} marks` : ''}
                    </p>
                    <h3 className="mt-1 truncate text-base font-semibold">{a.title}</h3>
                    <p className="text-muted-foreground truncate text-sm">
                      {a.subjectName}
                      {a.createdByName ? ` · by ${a.createdByName}` : ''}
                    </p>
                  </div>
                  <Badge variant="outline" className={cn(statusStyle[a.status])}>
                    {a.status === 'DRAFT'
                      ? 'Draft'
                      : a.status === 'PUBLISHED'
                        ? 'Published'
                        : 'Closed'}
                  </Badge>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                    <ClipboardList className="h-3.5 w-3.5" />
                    {a.submittedCount}/{a.studentCount} submitted · {a.gradedCount} graded ·{' '}
                    {a.releasedCount} released
                  </p>
                  <div className="flex items-center gap-2">
                    {a.canWrite && a.status !== 'CLOSED' ? (
                      <AssignmentStatusActions
                        assignmentId={a.id}
                        status={a.status}
                        title={a.title}
                      />
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => router.push(`/faculty/assignments/${a.id}/grade`)}
                    >
                      Grade
                    </Button>
                    {a.canWrite ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => router.push(`/faculty/assignments/${a.id}/edit`)}
                      >
                        Edit
                      </Button>
                    ) : null}
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          ))}
        </div>
      )}

      {data.totalPages > 1 ? <Pagination page={data.page} totalPages={data.totalPages} /> : null}
    </div>
  )
}
