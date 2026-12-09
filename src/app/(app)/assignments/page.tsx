'use client'

import * as React from 'react'
import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  CheckCircle2,
  Clock,
  ClipboardList,
  Filter,
  Paperclip,
  Plus,
  Search,
  TimerReset,
  Upload,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { assignments as initialAssignments, type Assignment } from '@/lib/mock-data'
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
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const STATUS_FILTERS: { label: string; key: 'all' | Assignment['status'] }[] = [
  { label: 'All', key: 'all' },
  { label: 'Pending', key: 'pending' },
  { label: 'Submitted', key: 'submitted' },
  { label: 'Graded', key: 'graded' },
  { label: 'Overdue', key: 'overdue' },
]

const statusStyle: Record<Assignment['status'], string> = {
  pending: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/20',
  submitted: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/20',
  graded: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  overdue: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/20',
}

function daysFromNow(iso: string) {
  const d = (new Date(iso).getTime() - Date.now()) / 86400000
  if (d < -1) return `${Math.abs(Math.round(d))}d ago`
  if (d < 0) return 'Today'
  if (d < 1) return 'Today'
  if (d < 2) return 'Tomorrow'
  return `in ${Math.round(d)}d`
}

export default function AssignmentsPage() {
  const [filter, setFilter] = useState<(typeof STATUS_FILTERS)[number]['key']>('all')
  const [q, setQ] = useState('')
  const [assignments, setAssignments] = useState(initialAssignments)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [activeSubmit, setActiveSubmit] = useState<Assignment | null>(null)
  const [submitNote, setSubmitNote] = useState('')
  const subjectsList = useMemo(
    () => Array.from(new Set(initialAssignments.map((a) => a.subject))),
    [],
  )
  const [subjectFilter, setSubjectFilter] = useState<Set<string>>(new Set(subjectsList))

  const toggleSubject = (s: string) => {
    setSubjectFilter((prev) => {
      const next = new Set(prev)
      if (next.has(s)) next.delete(s)
      else next.add(s)
      return next
    })
  }

  const openSubmit = (a: Assignment) => {
    setActiveSubmit(a)
    setSubmitNote('')
    setSubmitOpen(true)
  }

  const confirmSubmit = () => {
    if (!activeSubmit) return
    setAssignments((arr) =>
      arr.map((x) => (x.id === activeSubmit.id ? { ...x, status: 'submitted' as const } : x)),
    )
    toast.success(`Submitted “${activeSubmit.title}” — awaiting evaluation.`)
    setSubmitOpen(false)
  }

  const visible = assignments
    .filter((a) => (filter === 'all' ? true : a.status === filter))
    .filter((a) => subjectFilter.has(a.subject))
    .filter(
      (a) =>
        a.title.toLowerCase().includes(q.toLowerCase()) ||
        a.subject.toLowerCase().includes(q.toLowerCase()),
    )

  const counts = {
    pending: assignments.filter((a) => a.status === 'pending').length,
    submitted: assignments.filter((a) => a.status === 'submitted').length,
    graded: assignments.filter((a) => a.status === 'graded').length,
    overdue: assignments.filter((a) => a.status === 'overdue').length,
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assignments"
        title="Deadlines, submissions, grades — all in one place"
        description="Stay calm under deadlines. Filter by status, search instantly, submit in two clicks."
        actions={
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() =>
              openSubmit(assignments.find((a) => a.status === 'pending') ?? assignments[0])
            }
          >
            <Plus className="h-3.5 w-3.5" /> New submission
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Pending" value={counts.pending} icon={ClipboardList} accent="amber" />
        <StatCard
          label="Submitted"
          value={counts.submitted}
          icon={Upload}
          accent="cyan"
          delay={0.05}
        />
        <StatCard
          label="Graded"
          value={counts.graded}
          icon={CheckCircle2}
          accent="emerald"
          delay={0.1}
        />
        <StatCard
          label="Overdue"
          value={counts.overdue}
          icon={TimerReset}
          accent="rose"
          delay={0.15}
        />
      </div>

      {/* Toolbar */}
      <GlassCard className="flex flex-wrap items-center gap-3 p-3">
        <div className="bg-muted/60 flex flex-1 items-center gap-2 rounded-lg px-3">
          <Search className="text-muted-foreground h-4 w-4" />
          <input
            type="search"
            placeholder="Search assignments or subjects…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-full bg-transparent text-sm outline-none"
          />
        </div>
        <div className="bg-muted/60 flex items-center gap-1 rounded-lg p-0.5 text-xs">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                filter === f.key
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" className="gap-1.5">
                <Filter className="h-3.5 w-3.5" /> Subject
                <span className="text-muted-foreground ml-1 text-[10px]">
                  {subjectFilter.size}/{subjectsList.length}
                </span>
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Filter by subject</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {subjectsList.map((s) => (
              <DropdownMenuCheckboxItem
                key={s}
                checked={subjectFilter.has(s)}
                onCheckedChange={() => toggleSubject(s)}
              >
                {s}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </GlassCard>

      {/* List */}
      <div className="grid gap-4 lg:grid-cols-2">
        {visible.map((a, i) => {
          const due = new Date(a.dueDate)
          return (
            <motion.div
              key={a.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: i * 0.04 }}
            >
              <GlassCard interactive className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-primary text-xs font-medium">{a.subject}</p>
                    <h3 className="mt-1 line-clamp-1 text-base font-semibold">{a.title}</h3>
                    <p className="text-muted-foreground mt-1 line-clamp-2 text-sm">
                      {a.description}
                    </p>
                  </div>
                  <Badge
                    variant="secondary"
                    className={cn('shrink-0 rounded-full border capitalize', statusStyle[a.status])}
                  >
                    {a.status}
                  </Badge>
                </div>
                <div className="text-muted-foreground mt-4 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Due {due.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })} ·{' '}
                    {daysFromNow(a.dueDate)}
                  </span>
                  <div className="flex items-center gap-2">
                    {a.grade ? (
                      <span className="text-foreground font-semibold">Grade · {a.grade}</span>
                    ) : a.status === 'pending' || a.status === 'overdue' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => openSubmit(a)}
                      >
                        Submit
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => toast.info(`Opening details for “${a.title}”`)}
                      >
                        View
                      </Button>
                    )}
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          )
        })}

        {visible.length === 0 ? (
          <GlassCard className="col-span-full p-10 text-center">
            <p className="text-muted-foreground text-sm">No assignments match this filter.</p>
          </GlassCard>
        ) : null}
      </div>

      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit assignment</DialogTitle>
            <DialogDescription>
              Attach your work and add an optional note for your faculty.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label>Assignment</Label>
              <Select
                value={activeSubmit?.id}
                onValueChange={(v) => setActiveSubmit(assignments.find((a) => a.id === v) ?? null)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Pick an assignment" />
                </SelectTrigger>
                <SelectContent>
                  {assignments
                    .filter((a) => a.status === 'pending' || a.status === 'overdue')
                    .map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.title}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="file">Attach file</Label>
              <label
                htmlFor="file"
                className="border-border/60 hover:border-primary/40 hover:bg-primary/[0.03] flex h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-sm transition-colors"
              >
                <Paperclip className="text-muted-foreground h-4 w-4" />
                <span className="text-muted-foreground text-xs">
                  Click or drop a PDF, doc or zip
                </span>
                <Input
                  id="file"
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) toast.success(`Attached ${f.name}`)
                  }}
                />
              </label>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="note">Note to faculty (optional)</Label>
              <Textarea
                id="note"
                rows={3}
                value={submitNote}
                onChange={(e) => setSubmitNote(e.target.value)}
                placeholder="Mention anything your faculty should know."
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button onClick={confirmSubmit} disabled={!activeSubmit}>
              Submit assignment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
