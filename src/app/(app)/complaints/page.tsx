'use client'

import * as React from 'react'
import { useState } from 'react'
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
  Paperclip,
  Plus,
  Utensils,
  Wifi,
  GraduationCap,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { complaints as initialComplaints, type Complaint } from '@/lib/mock-data'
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

const categoryIcon: Record<Complaint['category'], React.ElementType> = {
  hostel: Building2,
  academic: GraduationCap,
  infrastructure: Wifi,
  mess: Utensils,
  other: MessageSquareWarning,
}

const statusBadge: Record<Complaint['status'], string> = {
  open: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/20',
  'in-progress': 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/20',
  resolved: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  closed: 'bg-muted text-muted-foreground',
}

const statusIcon: Record<Complaint['status'], React.ElementType> = {
  open: CircleDashed,
  'in-progress': CircleDot,
  resolved: CheckCircle2,
  closed: CheckCircle2,
}

const priorityTint: Record<Complaint['priority'], string> = {
  low: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  medium: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  high: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
}

export default function ComplaintsPage() {
  const [complaints, setComplaints] = useState(initialComplaints)
  const [active, setActive] = useState<Complaint>(initialComplaints[0])
  const [reply, setReply] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [draft, setDraft] = useState({
    subject: '',
    category: 'infrastructure' as Complaint['category'],
    priority: 'medium' as Complaint['priority'],
    description: '',
  })

  // Keep the active ticket in sync with edits in the list
  const syncActive = (next: Complaint) => {
    setActive(next)
    setComplaints((arr) => arr.map((c) => (c.id === next.id ? next : c)))
  }

  const sendReply = () => {
    const text = reply.trim()
    if (!text) {
      toast.error('Type a reply before sending.')
      return
    }
    syncActive({
      ...active,
      responses: active.responses + 1,
      lastUpdate: new Date().toISOString(),
      status: active.status === 'open' ? 'in-progress' : active.status,
    })
    setReply('')
    toast.success('Reply sent. The admin team has been notified.')
  }

  const createComplaint = () => {
    if (!draft.subject.trim() || !draft.description.trim()) {
      toast.error('Please add a subject and a description.')
      return
    }
    const id = `CMP-${2032 + complaints.length}`
    const now = new Date().toISOString()
    const next: Complaint = {
      id,
      subject: draft.subject.trim(),
      category: draft.category,
      status: 'open',
      priority: draft.priority,
      raisedAt: now,
      lastUpdate: now,
      description: draft.description.trim(),
      responses: 0,
    }
    setComplaints((arr) => [next, ...arr])
    setActive(next)
    setNewOpen(false)
    setDraft({ subject: '', category: 'infrastructure', priority: 'medium', description: '' })
    toast.success(`Complaint ${id} raised. We will keep you updated.`)
  }

  const counts = {
    open: complaints.filter((c) => c.status === 'open').length,
    inProgress: complaints.filter((c) => c.status === 'in-progress').length,
    resolved: complaints.filter((c) => c.status === 'resolved').length,
    closed: complaints.filter((c) => c.status === 'closed').length,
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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open" value={counts.open} icon={CircleDashed} accent="amber" />
        <StatCard
          label="In progress"
          value={counts.inProgress}
          icon={CircleDot}
          accent="blue"
          delay={0.05}
        />
        <StatCard
          label="Resolved this month"
          value={counts.resolved}
          icon={CheckCircle2}
          accent="emerald"
          delay={0.1}
        />
        <StatCard
          label="Avg. response time"
          value="9h"
          icon={Clock}
          accent="cyan"
          delay={0.15}
          hint="Across last 30 days"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* List */}
        <div className="space-y-3 lg:col-span-2">
          {complaints.map((c, i) => {
            const Icon = categoryIcon[c.category]
            const StatusIcon = statusIcon[c.status]
            const isActive = active.id === c.id
            return (
              <motion.button
                type="button"
                key={c.id}
                onClick={() => setActive(c)}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: i * 0.04 }}
                className={cn(
                  'group w-full rounded-2xl border p-4 text-left transition-all',
                  isActive
                    ? 'border-primary/40 bg-primary/[0.04] shadow-md'
                    : 'border-border/60 bg-card/60 hover:border-primary/30 hover:bg-primary/[0.02]',
                )}
              >
                <div className="flex items-start gap-3">
                  <span className="bg-muted/60 text-muted-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-muted-foreground font-mono text-[11px]">{c.id}</p>
                      <Badge
                        variant="secondary"
                        className={cn(
                          'rounded-full border text-[10px] capitalize',
                          statusBadge[c.status],
                        )}
                      >
                        <StatusIcon className="mr-1 h-3 w-3" /> {c.status.replace('-', ' ')}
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
                          priorityTint[c.priority],
                        )}
                      >
                        {c.priority}
                      </span>
                      <span>· {c.responses} replies</span>
                      <span>·</span>
                      <span>
                        {new Date(c.lastUpdate).toLocaleDateString('en-US', {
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
                <p className="text-muted-foreground font-mono text-xs">{active.id}</p>
                <Badge
                  variant="secondary"
                  className={cn(
                    'rounded-full border text-xs capitalize',
                    statusBadge[active.status],
                  )}
                >
                  {active.status.replace('-', ' ')}
                </Badge>
              </div>
              <h2 className="mt-2 text-xl font-semibold tracking-tight">{active.subject}</h2>
              <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="capitalize">Category · {active.category}</span>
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
                      priorityTint[active.priority],
                    )}
                  >
                    {active.priority}
                  </span>
                </span>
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
                <ol className="mt-3 space-y-3 border-l pl-4">
                  <li className="relative">
                    <span className="bg-primary border-background absolute top-1 -left-[7px] h-3 w-3 rounded-full border-2" />
                    <p className="text-sm font-medium">You raised this complaint</p>
                    <p className="text-muted-foreground text-xs">
                      {new Date(active.raisedAt).toLocaleString('en-US', {
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </p>
                  </li>
                  {active.responses > 0 ? (
                    <li className="relative">
                      <span className="border-background absolute top-1 -left-[7px] h-3 w-3 rounded-full border-2 bg-cyan-500" />
                      <p className="text-sm font-medium">Admin responded</p>
                      <p className="text-muted-foreground text-xs">
                        “Acknowledged. Forwarding to the {active.category} team.”
                      </p>
                    </li>
                  ) : null}
                  {active.status === 'in-progress' || active.status === 'resolved' ? (
                    <li className="relative">
                      <span className="border-background absolute top-1 -left-[7px] h-3 w-3 rounded-full border-2 bg-amber-500" />
                      <p className="text-sm font-medium">Assigned to {active.category} team</p>
                      <p className="text-muted-foreground text-xs">
                        ETA: 48 hours from assignment.
                      </p>
                    </li>
                  ) : null}
                  {active.status === 'resolved' || active.status === 'closed' ? (
                    <li className="relative">
                      <span className="border-background absolute top-1 -left-[7px] h-3 w-3 rounded-full border-2 bg-emerald-500" />
                      <p className="text-sm font-medium">Marked resolved</p>
                      <p className="text-muted-foreground text-xs">
                        {new Date(active.lastUpdate).toLocaleString('en-US', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </p>
                    </li>
                  ) : null}
                </ol>
              </div>

              <div>
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Add a reply
                </p>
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
                  placeholder="Add an update, screenshot link or new info…"
                  className="bg-muted/40 focus:border-primary/40 focus:ring-primary/20 mt-2 w-full rounded-xl border border-transparent px-3 py-2.5 text-sm transition-colors outline-none focus:bg-transparent focus:ring-2"
                />
                <div className="mt-2 flex items-center justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => toast.info('Attachments coming soon — paste a link for now.')}
                  >
                    <Paperclip className="h-3.5 w-3.5" /> Attach
                  </Button>
                  <Button size="sm" onClick={sendReply}>
                    Send reply
                  </Button>
                </div>
              </div>
            </div>
          </GlassCard>
        </motion.div>
      </div>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Raise a complaint</DialogTitle>
            <DialogDescription>
              We route tickets to the right team automatically. You will get a confirmation in your
              inbox.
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
                  onValueChange={(v) =>
                    setDraft((d) => ({ ...d, category: v as Complaint['category'] }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hostel">Hostel</SelectItem>
                    <SelectItem value="academic">Academic</SelectItem>
                    <SelectItem value="infrastructure">Infrastructure</SelectItem>
                    <SelectItem value="mess">Mess</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Priority</Label>
                <Select
                  value={draft.priority}
                  onValueChange={(v) =>
                    setDraft((d) => ({ ...d, priority: v as Complaint['priority'] }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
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
            <Button onClick={createComplaint}>Submit complaint</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
