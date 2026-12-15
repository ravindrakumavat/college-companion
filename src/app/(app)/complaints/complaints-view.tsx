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
  CircleDot,
  CircleDashed,
  Clock,
  MessageSquareWarning,
  Plus,
  Utensils,
  Wifi,
  GraduationCap,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type { ComplaintDetail, ComplaintHistoryItem } from '@/lib/student-data'
import { addComplaintReply, fileComplaint } from '@/lib/actions/student'
import { runAction } from '@/lib/run-action'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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

function statusLabel(status: string) {
  return status.replace('_', ' ').toLowerCase()
}

function historyLabel(h: ComplaintHistoryItem): string {
  switch (h.action) {
    case 'FILED':
      return 'You raised this complaint'
    case 'STATUS_CHANGED':
      return h.toStatus ? `Status changed to ${statusLabel(h.toStatus)}` : 'Status changed'
    case 'ASSIGNED':
      return h.note ?? `Assigned to ${h.actor}`
    case 'REPLY_ADDED':
      return `${h.actor} replied`
    case 'REOPENED':
      return 'Complaint reopened'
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
}

type ComplaintsData = {
  items: ComplaintDetail[]
  avgResponseHours: number | null
  enabledCategories: string[]
}

const ALL_CATEGORIES = [
  { value: 'HOSTEL', label: 'Hostel' },
  { value: 'ACADEMIC', label: 'Academic' },
  { value: 'INFRASTRUCTURE', label: 'Infrastructure' },
  { value: 'MESS', label: 'Mess' },
  { value: 'OTHER', label: 'Other' },
] as const

export function ComplaintsView({ data }: { data: ComplaintsData }) {
  const router = useRouter()
  const [activeId, setActiveId] = useState<string | null>(data.items[0]?.id ?? null)
  const [reply, setReply] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  // Only categories the college currently accepts (A4) are offered;
  // the server action enforces it as well. The default is the first
  // enabled one, so a disabled default can never be submitted.
  const enabledCategories = ALL_CATEGORIES.filter((c) => data.enabledCategories.includes(c.value))
  const defaultCategory = enabledCategories[0]?.value ?? 'OTHER'
  const [draft, setDraft] = useState({
    subject: '',
    category: defaultCategory,
    priority: 'MEDIUM',
    description: '',
  })
  const [isPending, startTransition] = useTransition()

  const active = data.items.find((c) => c.id === activeId) ?? data.items[0] ?? null
  const isClosed = active?.status === 'RESOLVED' || active?.status === 'CLOSED'

  const counts = {
    open: data.items.filter((c) => c.status === 'OPEN').length,
    inProgress: data.items.filter((c) => c.status === 'IN_PROGRESS').length,
    resolved: data.items.filter((c) => c.status === 'RESOLVED').length,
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
    startTransition(async () => {
      await runAction(
        () => addComplaintReply(fd),
        (res) => {
          setReply('')
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const createComplaint = () => {
    if (!draft.subject.trim() || !draft.description.trim()) {
      toast.error('Please add a subject and a description.')
      return
    }
    const fd = new FormData()
    fd.set('subject', draft.subject.trim())
    fd.set('category', draft.category)
    fd.set('priority', draft.priority)
    fd.set('description', draft.description.trim())
    startTransition(async () => {
      await runAction(
        () => fileComplaint(fd),
        (res) => {
          setNewOpen(false)
          setDraft({ subject: '', category: defaultCategory, priority: 'MEDIUM', description: '' })
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Complaints & feedback"
        title="A ticket system that actually moves"
        description="Raise complaints, track responses and watch each one progress from open to resolved."
        actions={
          <Button size="sm" className="gap-1.5" onClick={() => setNewOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New complaint
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Open"
          value={counts.open}
          icon={<CircleDashed className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="In progress"
          value={counts.inProgress}
          icon={<CircleDot className="h-5 w-5" />}
          accent="blue"
          delay={0.05}
        />
        <StatCard
          label="Resolved"
          value={counts.resolved}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
          delay={0.1}
        />
        <StatCard
          label="Avg. response time"
          value={data.avgResponseHours !== null ? `${Math.round(data.avgResponseHours)}h` : '—'}
          icon={<Clock className="h-5 w-5" />}
          accent="cyan"
          delay={0.15}
          hint="First admin response"
        />
      </div>

      {data.items.length === 0 ? (
        <GlassCard className="p-10 text-center">
          <p className="text-muted-foreground text-sm">
            No complaints yet. Raise one and it will show up here.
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
                      <div className="text-muted-foreground mt-2 flex items-center gap-2 text-[11px]">
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 font-semibold capitalize',
                            priorityTint[c.priority] ?? priorityTint.MEDIUM,
                          )}
                        >
                          {c.priority.toLowerCase()}
                        </span>
                        <span>· {c.replyCount} replies</span>
                        <span>·</span>
                        <span>
                          {new Date(c.raisedAt).toLocaleDateString('en-US', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </span>
                      </div>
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
                  <h2 className="mt-2 text-xl font-semibold tracking-tight">{active.subject}</h2>
                  <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="capitalize">Category · {active.category.toLowerCase()}</span>
                    <span>
                      Raised ·{' '}
                      {new Date(active.raisedAt).toLocaleDateString('en-US', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    <span>
                      Priority ·{' '}
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 font-semibold capitalize',
                          priorityTint[active.priority] ?? priorityTint.MEDIUM,
                        )}
                      >
                        {active.priority.toLowerCase()}
                      </span>
                    </span>
                    {active.assignee ? <span>Assigned to · {active.assignee}</span> : null}
                  </div>
                </div>

                <div className="space-y-5 p-5">
                  <div>
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      Description
                    </p>
                    <p className="mt-2 text-sm leading-relaxed">{active.description}</p>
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
                            {h.note ? (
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
                          <li key={r.id} className="border-border rounded-xl border p-3">
                            <p className="text-sm font-medium">
                              {r.isOwn ? 'You' : r.author}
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
                        This complaint is {statusLabel(active.status)} — file a new one if the issue
                        continues.
                      </p>
                    ) : (
                      <>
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
                          placeholder="Add an update or new info…"
                          className="bg-muted focus:border-foreground ring-ring mt-2 w-full rounded-xl border border-transparent px-3 py-2.5 text-sm transition-colors outline-none focus:bg-transparent focus:ring-2"
                        />
                        <div className="mt-2 flex items-center justify-end gap-2">
                          <Button size="sm" onClick={sendReply} disabled={isPending}>
                            {isPending ? 'Sending…' : 'Send reply'}
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          ) : null}
        </div>
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Raise a complaint</DialogTitle>
            <DialogDescription>
              We route tickets to the right team automatically. You will get a confirmation right
              here in the app.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label htmlFor="c-subject">Subject</Label>
              <Input
                id="c-subject"
                value={draft.subject}
                onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                placeholder="e.g. Hot water not available in mornings"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Category</Label>
                <Select
                  value={draft.category}
                  onValueChange={(v) => setDraft((d) => ({ ...d, category: v ?? defaultCategory }))}
                  items={Object.fromEntries(enabledCategories.map((c) => [c.value, c.label]))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {enabledCategories.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Priority</Label>
                <Select
                  value={draft.priority}
                  onValueChange={(v) => setDraft((d) => ({ ...d, priority: v ?? 'MEDIUM' }))}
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
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="c-desc">Description</Label>
              <Textarea
                id="c-desc"
                rows={4}
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="What is happening, where and since when?"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button onClick={createComplaint} disabled={isPending}>
              {isPending ? 'Submitting…' : 'Submit complaint'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
