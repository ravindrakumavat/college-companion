'use client'

import * as React from 'react'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  CircleDot,
  Filter,
  GraduationCap,
  MessageSquareWarning,
  Search,
  TriangleAlert,
  Utensils,
  Wifi,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type {
  ComplaintQueueFilters,
  StaffComplaintDetail,
  StaffComplaintsData,
} from '@/lib/complaints'
import type { ComplaintHistoryItem } from '@/lib/student-data'
import {
  addStaffComplaintReply,
  assignComplaint,
  changeComplaintPriority,
  changeComplaintStatus,
} from '@/lib/actions/complaints'
import { runAction } from '@/lib/run-action'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Pagination } from '@/components/shared/pagination'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const categoryIcon: Record<string, React.ElementType> = {
  HOSTEL: Building2,
  ACADEMIC: GraduationCap,
  INFRASTRUCTURE: Wifi,
  MESS: Utensils,
  OTHER: MessageSquareWarning,
}

const statusBadge: Record<string, string> = {
  OPEN: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  IN_PROGRESS:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  RESOLVED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  CLOSED: 'bg-muted text-muted-foreground',
}

const statusIcon: Record<string, React.ElementType> = {
  OPEN: CircleDashed,
  IN_PROGRESS: CircleDot,
  RESOLVED: CheckCircle2,
  CLOSED: CheckCircle2,
}

const priorityTint: Record<string, string> = {
  LOW: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
  MEDIUM: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  HIGH: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
}

const STATUS_FILTERS = [
  { label: 'All statuses', key: 'all' },
  { label: 'Open', key: 'OPEN' },
  { label: 'In progress', key: 'IN_PROGRESS' },
  { label: 'Resolved', key: 'RESOLVED' },
  { label: 'Closed', key: 'CLOSED' },
] as const

const CATEGORY_FILTERS = [
  { label: 'All categories', key: 'all' },
  { label: 'Hostel', key: 'HOSTEL' },
  { label: 'Academic', key: 'ACADEMIC' },
  { label: 'Infrastructure', key: 'INFRASTRUCTURE' },
  { label: 'Mess', key: 'MESS' },
  { label: 'Other', key: 'OTHER' },
] as const

const PRIORITY_FILTERS = [
  { label: 'All priorities', key: 'all' },
  { label: 'Low', key: 'LOW' },
  { label: 'Medium', key: 'MEDIUM' },
  { label: 'High', key: 'HIGH' },
] as const

function statusLabel(status: string): string {
  return status === 'IN_PROGRESS' ? 'in progress' : status.toLowerCase()
}

function categoryLabel(category: string): string {
  return category.charAt(0) + category.slice(1).toLowerCase()
}

/** The allowed next statuses, mirroring the server rule in
 * changeComplaintStatus (the server re-validates; this only decides
 * which buttons to show). CLOSED is terminal; RESOLVED may close or
 * reopen. */
const NEXT_STATUSES: Record<string, { to: string; label: string }[]> = {
  OPEN: [{ to: 'IN_PROGRESS', label: 'Start working' }],
  IN_PROGRESS: [{ to: 'RESOLVED', label: 'Mark resolved' }],
  RESOLVED: [
    { to: 'CLOSED', label: 'Close' },
    { to: 'IN_PROGRESS', label: 'Reopen' },
  ],
  CLOSED: [],
}

function historyLabel(h: ComplaintHistoryItem): string {
  switch (h.action) {
    case 'FILED':
      return `${h.actor} raised this complaint`
    case 'STATUS_CHANGED':
      // Priority changes ride on STATUS_CHANGED with the mapping in
      // the note (spec A4); escalation rows carry an "Escalated:"
      // note. Both read as their note, not as a status change.
      if (h.note) return h.note
      return h.toStatus ? `Status changed to ${statusLabel(h.toStatus)}` : 'Status changed'
    case 'ASSIGNED':
      return h.note ?? 'Assigned'
    case 'REPLY_ADDED':
      return h.note ?? `${h.actor} replied`
    case 'REOPENED':
      return 'Complaint reopened'
    case 'RESOLVED':
      return 'Marked resolved'
    case 'CLOSED':
      return 'Marked closed'
    default:
      return h.action.replace('_', ' ').toLowerCase()
  }
}

const historyDot: Record<string, string> = {
  FILED: 'bg-primary',
  STATUS_CHANGED: 'bg-neutral-500',
  ASSIGNED: 'bg-neutral-500',
  REPLY_ADDED: 'bg-neutral-500',
  REOPENED: 'bg-neutral-500',
  RESOLVED: 'bg-neutral-500',
  CLOSED: 'bg-muted-foreground',
}

export type StaffComplaintsFilters = {
  q: string
  status: string
  category: string
  priority: string
  overdue: boolean
  assigneeId: string
}

export function StaffComplaintsView({
  data,
  scope,
  canAssign,
  filters,
}: {
  data: StaffComplaintsData
  /** 'admin' for the full college queue, 'faculty' for the
   * assigned/department queue. */
  scope: 'admin' | 'faculty'
  /** Admin always; faculty only when HoD. */
  canAssign: boolean
  filters: StaffComplaintsFilters
}) {
  const router = useRouter()
  const { q, setQ, pushParams } = useFilterParams(filters.q)
  const [activeId, setActiveId] = useState<string | null>(data.items[0]?.id ?? null)
  const [reply, setReply] = useState('')
  const [isInternal, setIsInternal] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [isPending, startTransition] = useTransition()

  // The active complaint is derived during render, falling back to
  // the first listed item: changing the page or a filter can leave
  // activeId pointing at a row that is no longer listed, and the
  // fallback keeps the detail panel valid without syncing state in
  // an effect.
  const active: StaffComplaintDetail | null =
    data.items.find((c) => c.id === activeId) ?? data.items[0] ?? null
  const isClosed = active?.status === 'RESOLVED' || active?.status === 'CLOSED'

  const runStaffAction = (
    action: (fd: FormData) => Promise<{ ok: boolean; message: string }>,
    fd: FormData,
  ) => {
    startTransition(async () => {
      await runAction(
        () => action(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const changeStatus = (toStatus: string) => {
    if (!active) return
    const fd = new FormData()
    fd.set('complaintId', active.id)
    fd.set('toStatus', toStatus)
    runStaffAction(changeComplaintStatus, fd)
  }

  const changePriority = (priority: string) => {
    if (!active) return
    const fd = new FormData()
    fd.set('complaintId', active.id)
    fd.set('priority', priority)
    runStaffAction(changeComplaintPriority, fd)
  }

  const assignTo = (assigneeId: string) => {
    if (!active) return
    const fd = new FormData()
    fd.set('complaintId', active.id)
    fd.set('assigneeId', assigneeId)
    runStaffAction(assignComplaint, fd)
  }

  const sendReply = () => {
    if (!active) return
    const text = reply.trim()
    if (!text) {
      toast.error('Type a reply before sending.')
      return
    }
    const fd = new FormData()
    fd.set('complaintId', active.id)
    fd.set('body', text)
    fd.set('internal', isInternal ? 'true' : 'false')
    startTransition(async () => {
      await runAction(
        () => addStaffComplaintReply(fd),
        (res) => {
          setReply('')
          setIsInternal(false)
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const filterDropdown = (
    label: string,
    value: string,
    options: readonly { label: string; key: string }[],
    param: keyof ComplaintQueueFilters,
  ) => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <Filter className="h-3.5 w-3.5" />
        {options.find((o) => o.key === value)?.label ?? label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(v) => pushParams({ [param]: v === 'all' ? undefined : v, page: '1' })}
        >
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.key} value={o.key}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={scope === 'admin' ? 'Admin' : 'Faculty'}
        title="Complaints"
        description={
          scope === 'admin'
            ? 'Every complaint in the college — assign, prioritise, reply and watch the SLA clock.'
            : 'Complaints assigned to you or from your department — reply, update the status and keep the SLA clock in view.'
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Open"
          value={data.counts.open}
          icon={<CircleDashed className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="In progress"
          value={data.counts.inProgress}
          icon={<CircleDot className="h-5 w-5" />}
          accent="blue"
          delay={0.05}
        />
        <StatCard
          label="Overdue"
          value={data.counts.overdue}
          icon={<TriangleAlert className="h-5 w-5" />}
          accent="rose"
          delay={0.1}
          hint="Past the SLA due time"
        />
        <StatCard
          label="Resolved"
          value={data.counts.resolved}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
          delay={0.15}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search number, subject or description"
            className="pl-9"
          />
        </div>
        {filterDropdown('Status', filters.status, STATUS_FILTERS, 'status')}
        {filterDropdown('Category', filters.category, CATEGORY_FILTERS, 'category')}
        {filterDropdown('Priority', filters.priority, PRIORITY_FILTERS, 'priority')}
        {scope === 'admin'
          ? filterDropdown(
              'Assignee',
              filters.assigneeId,
              [
                { label: 'All assignees', key: 'all' },
                { label: 'Unassigned', key: 'unassigned' },
                ...data.staff.map((s) => ({ label: s.name, key: s.id })),
              ],
              'assigneeId',
            )
          : null}
        <Button
          variant={filters.overdue ? 'default' : 'outline'}
          size="sm"
          className="gap-1.5"
          onClick={() => pushParams({ overdue: filters.overdue ? undefined : 'true', page: '1' })}
        >
          <TriangleAlert className="h-3.5 w-3.5" /> Overdue only
        </Button>
      </div>

      {data.items.length === 0 ? (
        <GlassCard className="p-10 text-center">
          <p className="text-muted-foreground text-sm">
            {scope === 'admin'
              ? 'No complaints match these filters.'
              : 'Nothing here yet — complaints assigned to you or from your department will show up here.'}
          </p>
        </GlassCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-5">
          {/* List */}
          <div className="space-y-3 lg:col-span-2">
            {data.items.map((c, i) => {
              const Icon = categoryIcon[c.category] ?? MessageSquareWarning
              const StatusIcon = statusIcon[c.status] ?? CircleDashed
              const isActive = active?.id === c.id
              return (
                <motion.button
                  type="button"
                  key={c.id}
                  onClick={() => setActiveId(c.id)}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.04 }}
                  className={cn(
                    'group w-full rounded-2xl border p-4 text-left transition-[transform,opacity,background-color,border-color,color] duration-150',
                    isActive
                      ? 'border-foreground bg-muted shadow-sm'
                      : 'border-border bg-card hover:border-foreground hover:bg-primary/[0.02]',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span className="bg-muted text-muted-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-muted-foreground font-mono text-[11px]">{c.number}</p>
                        <Badge
                          variant="secondary"
                          className={cn(
                            'rounded-full border text-[10px] capitalize',
                            statusBadge[c.status] ?? statusBadge.OPEN,
                          )}
                        >
                          <StatusIcon className="mr-1 h-3 w-3" /> {statusLabel(c.status)}
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-1 text-sm font-semibold">{c.subject}</p>
                      <p className="text-muted-foreground mt-0.5 line-clamp-1 text-xs">
                        {c.description}
                      </p>
                      <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 font-semibold capitalize',
                            priorityTint[c.priority] ?? priorityTint.MEDIUM,
                          )}
                        >
                          {c.priority.toLowerCase()}
                        </span>
                        {c.isOverdue ? (
                          <span className="rounded-full bg-neutral-500 px-1.5 py-0.5 font-semibold text-neutral-600 dark:text-neutral-400">
                            Overdue
                          </span>
                        ) : null}
                        {c.escalated ? (
                          <span className="rounded-full bg-neutral-500 px-1.5 py-0.5 font-semibold text-neutral-600 dark:text-neutral-400">
                            Escalated
                          </span>
                        ) : null}
                        <span>· {c.replyCount} replies</span>
                        <span>·</span>
                        <span
                          className={cn(
                            c.isOverdue && 'font-semibold text-neutral-600 dark:text-neutral-400',
                          )}
                        >
                          {c.slaText}
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-1 text-[11px]">
                        {c.raisedBy}
                        {c.assignee ? ` · Assigned to ${c.assignee}` : ' · Unassigned'}
                      </p>
                    </div>
                    <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0 self-center transition-transform group-hover:translate-x-0.5" />
                  </div>
                </motion.button>
              )
            })}
          </div>

          {/* Detail */}
          {active ? (
            <motion.div
              key={active.id}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-3"
            >
              <GlassCard className="overflow-hidden">
                <div className="border-b p-5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-muted-foreground font-mono text-xs">{active.number}</p>
                    <div className="flex items-center gap-2">
                      {active.isOverdue ? (
                        <Badge
                          variant="secondary"
                          className="rounded-full border border-neutral-200 bg-neutral-500 text-[10px] text-neutral-600 dark:border-neutral-700 dark:text-neutral-400"
                        >
                          <TriangleAlert className="mr-1 h-3 w-3" /> Overdue
                        </Badge>
                      ) : null}
                      {active.escalated ? (
                        <Badge
                          variant="secondary"
                          className="rounded-full border border-neutral-200 bg-neutral-500 text-[10px] text-neutral-600 dark:border-neutral-700 dark:text-neutral-400"
                        >
                          Escalated
                        </Badge>
                      ) : null}
                      <Badge
                        variant="secondary"
                        className={cn(
                          'rounded-full border text-xs capitalize',
                          statusBadge[active.status] ?? statusBadge.OPEN,
                        )}
                      >
                        {statusLabel(active.status)}
                      </Badge>
                    </div>
                  </div>
                  <h2 className="mt-2 text-xl font-semibold tracking-tight">{active.subject}</h2>
                  <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span>Raised by · {active.raisedBy}</span>
                    <span>Category · {categoryLabel(active.category)}</span>
                    <span>
                      Raised ·{' '}
                      {new Date(active.raisedAt).toLocaleDateString('en-US', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    <span
                      className={cn(
                        active.isOverdue && 'font-semibold text-neutral-600 dark:text-neutral-400',
                      )}
                    >
                      SLA · {active.slaText}
                    </span>
                    {active.resolvedIn ? <span>Resolved in · {active.resolvedIn}</span> : null}
                  </div>
                </div>

                <div className="space-y-5 p-5">
                  <div>
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      Description
                    </p>
                    <p className="mt-2 text-sm leading-relaxed">{active.description}</p>
                  </div>

                  {/* Staff controls */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="grid gap-1.5">
                      <Label>Assigned to</Label>
                      {canAssign ? (
                        <Select
                          value={active.assigneeId ?? ''}
                          onValueChange={(v) => {
                            if (v && v !== active.assigneeId) assignTo(v)
                          }}
                          items={Object.fromEntries(
                            data.staff.map(
                              (s) =>
                                [s.id, `${s.name} · ${s.role === 'HOD' ? 'HoD' : 'Faculty'}`] as [
                                  string,
                                  string,
                                ],
                            ),
                          )}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Unassigned" />
                          </SelectTrigger>
                          <SelectContent>
                            {data.staff.map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.name} · {s.role === 'HOD' ? 'HoD' : 'Faculty'}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <p className="text-sm">{active.assignee ?? 'Unassigned'}</p>
                      )}
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Priority</Label>
                      <Select
                        value={active.priority}
                        onValueChange={(v) => {
                          if (v && v !== active.priority) changePriority(v)
                        }}
                        items={{ LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="LOW">Low</SelectItem>
                          <SelectItem value="MEDIUM">Medium</SelectItem>
                          <SelectItem value="HIGH">High</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Status</Label>
                      {NEXT_STATUSES[active.status].length === 0 ? (
                        <p className="text-muted-foreground text-sm">
                          Closed — no further status changes.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {NEXT_STATUSES[active.status].map((n) =>
                            n.to === 'CLOSED' ? (
                              <Button
                                key={n.to}
                                size="sm"
                                variant="outline"
                                onClick={() => setCloseOpen(true)}
                                disabled={isPending}
                              >
                                {n.label}
                              </Button>
                            ) : (
                              <Button
                                key={n.to}
                                size="sm"
                                variant={
                                  n.to === 'IN_PROGRESS' && active.status === 'RESOLVED'
                                    ? 'outline'
                                    : 'default'
                                }
                                onClick={() => changeStatus(n.to)}
                                disabled={isPending}
                              >
                                {n.label}
                              </Button>
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      Activity
                    </p>
                    {active.history.length === 0 ? (
                      <p className="text-muted-foreground mt-2 text-sm">No activity yet.</p>
                    ) : (
                      <ol className="mt-3 space-y-3 border-l pl-4">
                        {active.history.map((h, idx) => (
                          <li key={idx} className="relative">
                            <span
                              className={cn(
                                'border-background absolute top-1 -left-[7px] h-3 w-3 rounded-full border-2',
                                historyDot[h.action] ?? 'bg-muted-foreground',
                              )}
                            />
                            <p className="text-sm font-medium">{historyLabel(h)}</p>
                            <p className="text-muted-foreground text-xs">
                              {h.actor} ·{' '}
                              {new Date(h.at).toLocaleString('en-US', {
                                day: 'numeric',
                                month: 'short',
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </p>
                            {/* The note is shown only when it is not
                              already the label: priority/escalation rows
                              (STATUS_CHANGED) and internal-note rows
                              (REPLY_ADDED) carry their text in the label. */}
                            {h.note &&
                            h.action !== 'STATUS_CHANGED' &&
                            h.action !== 'REPLY_ADDED' ? (
                              <p className="text-muted-foreground mt-0.5 text-xs">{h.note}</p>
                            ) : null}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>

                  {active.replies.length > 0 ? (
                    <div>
                      <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                        Replies
                      </p>
                      <ul className="mt-3 space-y-3">
                        {active.replies.map((r) => (
                          <li
                            key={r.id}
                            className={cn(
                              'border-border rounded-xl border p-3',
                              r.isInternal && 'border-border bg-muted',
                            )}
                          >
                            <p className="text-sm font-medium">
                              {r.isOwn ? 'You' : r.author}
                              {r.isInternal ? (
                                <Badge
                                  variant="secondary"
                                  className="ml-2 rounded-full border border-neutral-200 bg-neutral-500 text-[10px] text-neutral-700 dark:border-neutral-700 dark:text-neutral-400"
                                >
                                  Internal note
                                </Badge>
                              ) : null}
                              <span className="text-muted-foreground ml-2 text-xs font-normal">
                                {new Date(r.at).toLocaleString('en-US', {
                                  day: 'numeric',
                                  month: 'short',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </span>
                            </p>
                            <p className="mt-1 text-sm leading-relaxed">{r.body}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div>
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      Add a reply
                    </p>
                    {isClosed ? (
                      <p className="text-muted-foreground mt-2 text-sm">
                        This complaint is {statusLabel(active.status)} — only an internal note can
                        be added.
                      </p>
                    ) : null}
                    <textarea
                      rows={3}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault()
                          sendReply()
                        }
                      }}
                      placeholder={
                        isInternal
                          ? 'Internal note — visible to staff only…'
                          : 'Reply to the student…'
                      }
                      className="bg-muted focus:border-foreground ring-ring mt-2 w-full rounded-xl border border-transparent px-3 py-2.5 text-sm transition-colors outline-none focus:bg-transparent focus:ring-2"
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Switch checked={isInternal} onCheckedChange={setIsInternal} />
                        <span className="text-muted-foreground">Internal note (staff only)</span>
                      </label>
                      <Button size="sm" onClick={sendReply} disabled={isPending}>
                        {isPending ? 'Sending…' : isInternal ? 'Add note' : 'Send reply'}
                      </Button>
                    </div>
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          ) : null}
        </div>
      )}

      {data.totalPages > 1 ? <Pagination page={data.page} totalPages={data.totalPages} /> : null}

      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Close “{active?.subject}”?</DialogTitle>
            <DialogDescription>
              Closing is final — the student can no longer reply, and the status cannot be changed
              again. Internal notes can still be added.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Keep open</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                setCloseOpen(false)
                changeStatus('CLOSED')
              }}
            >
              Close complaint
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
