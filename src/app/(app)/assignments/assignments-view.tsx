'use client'

import * as React from 'react'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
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

import { cn, formatBytes, formatWallClockDate } from '@/lib/utils'
import type { AssignmentListItem } from '@/lib/student-data'
import { submitAssignment } from '@/lib/actions/student'
import { runAction } from '@/lib/run-action'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Pagination } from '@/components/shared/pagination'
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
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const STATUS_FILTERS = [
  { label: 'All', key: 'all' },
  { label: 'Pending', key: 'pending' },
  { label: 'Submitted', key: 'submitted' },
  { label: 'Graded', key: 'graded' },
  { label: 'Overdue', key: 'overdue' },
] as const

type StatusKey = (typeof STATUS_FILTERS)[number]['key']

const statusStyle: Record<AssignmentListItem['status'], string> = {
  pending:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  submitted:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  graded:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  overdue:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

function daysFromNow(iso: string) {
  const d = (new Date(iso).getTime() - Date.now()) / 86400000
  if (d < -1) return `${Math.abs(Math.round(d))}d ago`
  if (d < 1) return 'Today'
  if (d < 2) return 'Tomorrow'
  return `in ${Math.round(d)}d`
}

type AssignmentsData = {
  items: AssignmentListItem[]
  total: number
  totalPages: number
  page: number
  submittable: {
    id: string
    title: string
    dueDate: string
    resubmissionAllowed: boolean
    willBeLate: boolean
  }[]
}

export function AssignmentsView({
  data,
  counts,
  subjects,
  filters,
}: {
  data: AssignmentsData
  counts: { pending: number; submitted: number; graded: number; overdue: number }
  subjects: { id: string; name: string }[]
  filters: { q: string; status: StatusKey; subjectId: string }
}) {
  const router = useRouter()
  const [submitOpen, setSubmitOpen] = useState(false)
  const [activeSubmitId, setActiveSubmitId] = useState<string | null>(null)
  const [submitNote, setSubmitNote] = useState('')
  const [submitFile, setSubmitFile] = useState<File | null>(null)
  const [detail, setDetail] = useState<AssignmentListItem | null>(null)
  const [isPending, startTransition] = useTransition()
  const { q, setQ, pushParams } = useFilterParams(filters.q)

  const activeSubmit = data.submittable.find((a) => a.id === activeSubmitId) ?? null

  const openSubmit = (id?: string) => {
    const target = id ?? data.submittable[0]?.id
    if (!target) {
      toast.info('Nothing to submit right now.')
      return
    }
    setActiveSubmitId(target)
    setSubmitNote('')
    setSubmitFile(null)
    setSubmitOpen(true)
  }

  const confirmSubmit = () => {
    if (!activeSubmit) return
    if (!submitFile) {
      toast.error('Attach a file to submit.')
      return
    }
    const fd = new FormData()
    fd.set('assignmentId', activeSubmit.id)
    fd.set('note', submitNote)
    fd.set('file', submitFile)
    startTransition(async () => {
      await runAction(
        () => submitAssignment(fd),
        (res) => {
          toast.success(res.message)
          setSubmitOpen(false)
          router.refresh()
        },
      )
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assignments"
        title="Deadlines, submissions, grades — all in one place"
        description="Stay calm under deadlines. Filter by status, search instantly, submit in two clicks."
        actions={
          <Button size="sm" className="gap-1.5" onClick={() => openSubmit()}>
            <Plus className="h-3.5 w-3.5" /> New submission
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Pending"
          value={counts.pending}
          icon={<ClipboardList className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Submitted"
          value={counts.submitted}
          icon={<Upload className="h-5 w-5" />}
          accent="cyan"
          delay={0.05}
        />
        <StatCard
          label="Graded"
          value={counts.graded}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
          delay={0.1}
        />
        <StatCard
          label="Overdue"
          value={counts.overdue}
          icon={<TimerReset className="h-5 w-5" />}
          accent="rose"
          delay={0.15}
        />
      </div>

      {/* Toolbar */}
      <GlassCard className="flex flex-wrap items-center gap-3 p-3">
        <div className="bg-muted flex flex-1 items-center gap-2 rounded-lg px-3">
          <Search className="text-muted-foreground h-4 w-4" />
          <input
            type="search"
            placeholder="Search assignments or subjects…"
            aria-label="Search assignments or subjects"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-full bg-transparent text-sm outline-none"
          />
        </div>
        <div className="bg-muted flex items-center gap-1 rounded-lg p-0.5 text-xs">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => pushParams({ status: f.key === 'all' ? undefined : f.key, page: '1' })}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                filters.status === f.key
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
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Filter by subject</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={filters.subjectId}
              onValueChange={(v) => pushParams({ subject: v === 'all' ? undefined : v, page: '1' })}
            >
              <DropdownMenuRadioItem value="all">All subjects</DropdownMenuRadioItem>
              {subjects.map((s) => (
                <DropdownMenuRadioItem key={s.id} value={s.id}>
                  {s.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </GlassCard>

      {/* List */}
      <div className="grid gap-4 lg:grid-cols-2">
        {data.items.map((a, i) => {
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
                      {a.description ?? 'No description.'}
                    </p>
                  </div>
                  <Badge
                    variant="secondary"
                    className={cn('shrink-0 rounded-full border capitalize', statusStyle[a.status])}
                  >
                    {a.status}
                  </Badge>
                </div>
                <div className="text-muted-foreground mt-4 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Due {formatWallClockDate(a.dueDate)} · {daysFromNow(a.dueDate)}
                    {a.isLate ? ' · Late' : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    {a.grade ? (
                      <span className="text-foreground font-semibold">
                        Grade · {a.grade.letter ?? '—'}
                        {a.grade.marks !== null
                          ? ` · ${a.grade.marks}/${a.grade.totalMarks ?? '—'}`
                          : ''}
                      </span>
                    ) : null}
                    {a.canSubmit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => openSubmit(a.id)}
                      >
                        Submit
                      </Button>
                    ) : a.canResubmit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => openSubmit(a.id)}
                      >
                        Resubmit
                      </Button>
                    ) : a.status === 'overdue' ? (
                      <span className="text-xs font-medium text-neutral-500">Past due</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setDetail(a)}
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

        {data.items.length === 0 ? (
          <GlassCard className="col-span-full p-10 text-center">
            <p className="text-muted-foreground text-sm">No assignments match this filter.</p>
          </GlassCard>
        ) : null}
      </div>

      <Pagination page={data.page} totalPages={data.totalPages} />

      {/* Submit dialog */}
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
                value={activeSubmitId ?? undefined}
                onValueChange={(v) => setActiveSubmitId(v)}
                items={data.submittable.map((a) => ({ value: a.id, label: a.title }))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Pick an assignment" />
                </SelectTrigger>
                <SelectContent>
                  {data.submittable.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {activeSubmit ? (
                <p className="text-muted-foreground text-xs">
                  Due {formatWallClockDate(activeSubmit.dueDate)}
                  {activeSubmit.willBeLate ? ' · overdue — will be marked late' : ''}
                  {activeSubmit.resubmissionAllowed ? ' · resubmission allowed' : ''}
                </p>
              ) : null}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="file">Attach file</Label>
              <label
                htmlFor="file"
                className="border-border hover:border-foreground hover:bg-primary/[0.03] flex h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-sm transition-colors"
              >
                <Paperclip className="text-muted-foreground h-4 w-4" />
                <span className="text-muted-foreground text-xs">
                  {submitFile ? submitFile.name : 'Click or drop a PDF, doc or zip (max 10 MB)'}
                </span>
                <Input
                  id="file"
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) setSubmitFile(f)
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
            <Button onClick={confirmSubmit} disabled={!activeSubmit || isPending}>
              {isPending ? 'Submitting…' : 'Submit assignment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Details dialog */}
      <Dialog open={detail !== null} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{detail?.title}</DialogTitle>
            <DialogDescription>
              {detail?.subject} · due{' '}
              {detail
                ? formatWallClockDate(detail.dueDate, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground leading-relaxed">
              {detail?.description ?? 'No description.'}
            </p>
            {detail?.rubric ? (
              <p className="leading-relaxed">
                <span className="font-medium">Rubric: </span>
                <span className="text-muted-foreground">{detail.rubric}</span>
              </p>
            ) : null}
            {detail && detail.files.length > 0 ? (
              <div>
                <p className="font-medium">Attached files</p>
                <ul className="mt-1 space-y-1">
                  {detail.files.map((f) => (
                    <li key={f.id} className="flex items-center gap-1.5">
                      <Paperclip className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
                      <a href={`/api/files/${f.id}`} className="truncate hover:underline">
                        {f.fileName}
                      </a>
                      <span className="text-muted-foreground shrink-0">
                        · {formatBytes(f.sizeBytes)} · Not scanned for viruses yet
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {detail?.submittedAt ? (
              <p>
                Submitted{' '}
                {formatWallClockDate(detail.submittedAt, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
                {detail.isLate ? ' (late)' : ''}
              </p>
            ) : null}
            {detail?.grade ? (
              <div className="border-border rounded-xl border p-3">
                <p className="font-semibold">
                  Grade · {detail.grade.letter ?? '—'}
                  {detail.grade.marks !== null
                    ? ` · ${detail.grade.marks}/${detail.grade.totalMarks ?? '—'}`
                    : ''}
                </p>
                {detail.grade.feedback ? (
                  <p className="text-muted-foreground mt-1">{detail.grade.feedback}</p>
                ) : null}
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Close</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
