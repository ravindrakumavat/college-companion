'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ClipboardCheck, ClipboardList, Download, Megaphone, Users } from 'lucide-react'

import { cn, formatWallClockDate } from '@/lib/utils'
import type { FacultyGradeData, GradeRow } from '@/lib/faculty-data'
import { releaseGrades, saveGrade } from '@/lib/actions/faculty'
import { runAction } from '@/lib/run-action'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Button, buttonVariants } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const GRADE_LETTERS = ['O', 'A+', 'A', 'B', 'C', 'D', 'E', 'P', 'F'] as const

const statusStyle: Record<GradeRow['status'], string> = {
  'not-submitted': 'bg-muted text-muted-foreground border-border',
  submitted:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  late: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  graded:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  released:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

const statusLabel: Record<GradeRow['status'], string> = {
  'not-submitted': 'Not submitted',
  submitted: 'Submitted',
  late: 'Late',
  graded: 'Graded',
  released: 'Released',
}

// One student's grade form. Marks are offered only when the
// assignment has total marks; otherwise it is letter-only. A released
// grade stays editable — saving it writes a correction, never a
// silent overwrite.
function GradeRowForm({
  row,
  totalMarks,
  canWrite,
}: {
  row: GradeRow
  totalMarks: number | null
  canWrite: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [marks, setMarks] = useState(
    row.grade?.marks === null ? '' : String(row.grade?.marks ?? ''),
  )
  const [letter, setLetter] = useState(row.grade?.gradeLetter ?? '')
  const [feedback, setFeedback] = useState(row.grade?.feedback ?? '')

  if (!row.submissionId) {
    return <p className="text-muted-foreground text-xs">No submission to grade yet.</p>
  }

  const save = () => {
    const fd = new FormData()
    fd.set('submissionId', row.submissionId as string)
    fd.set('marks', marks)
    fd.set('gradeLetter', letter)
    fd.set('feedback', feedback)
    startTransition(async () => {
      await runAction(
        () => saveGrade(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[7rem_8rem_1fr]">
        <div className="space-y-1">
          <Label htmlFor={`marks-${row.studentId}`}>Marks</Label>
          <Input
            id={`marks-${row.studentId}`}
            type="number"
            min={0}
            max={totalMarks ?? undefined}
            step="0.5"
            value={marks}
            onChange={(e) => setMarks(e.target.value)}
            disabled={!canWrite || totalMarks === null || isPending}
            placeholder={totalMarks === null ? '—' : `/${totalMarks}`}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`letter-${row.studentId}`}>Letter</Label>
          <Select
            value={letter}
            onValueChange={(v) => setLetter(!v || v === '__none' ? '' : v)}
            disabled={!canWrite || isPending}
            items={[
              { value: '__none', label: '—' },
              ...GRADE_LETTERS.map((l) => ({ value: l, label: l })),
            ]}
          >
            <SelectTrigger id={`letter-${row.studentId}`}>
              <SelectValue placeholder="—" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">—</SelectItem>
              {GRADE_LETTERS.map((l) => (
                <SelectItem key={l} value={l}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`feedback-${row.studentId}`}>Feedback</Label>
          <Textarea
            id={`feedback-${row.studentId}`}
            rows={1}
            maxLength={2000}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            disabled={!canWrite || isPending}
            placeholder="What went well, what to improve."
          />
        </div>
      </div>
      {totalMarks === null ? (
        <p className="text-muted-foreground text-xs">
          Letter only — this assignment has no total marks set.
        </p>
      ) : null}
      {row.grade?.released ? (
        <p className="text-muted-foreground text-xs">
          Released — saving will correct the grade, and the student will see the new value.
        </p>
      ) : null}
      {canWrite ? (
        <Button size="sm" onClick={save} disabled={isPending}>
          {isPending ? 'Saving…' : 'Save grade'}
        </Button>
      ) : null}
    </div>
  )
}

export function GradeView({ data }: { data: FacultyGradeData }) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [releaseOpen, setReleaseOpen] = useState(false)
  const a = data.assignment

  const release = () => {
    const fd = new FormData()
    fd.set('assignmentId', a.id)
    startTransition(async () => {
      await runAction(
        () => releaseGrades(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty · Assignments"
        title={a.title}
        description={`${a.subjectName} (${a.subjectCode}) · Section ${a.sectionName ?? '—'} · Due ${formatWallClockDate(a.dueDate, { day: 'numeric', month: 'short', year: 'numeric' })}${a.totalMarks !== null ? ` · ${a.totalMarks} marks` : ' · Letter only'} · ${a.status === 'DRAFT' ? 'Draft' : a.status === 'PUBLISHED' ? 'Published' : 'Closed'}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/faculty/assignments/${a.id}/marks.csv`}
              className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'gap-1.5')}
            >
              <Download className="h-3.5 w-3.5" /> Marks CSV
            </a>
            {data.canWrite ? (
              <Button
                size="sm"
                className="gap-1.5"
                disabled={data.releasableCount === 0}
                onClick={() => setReleaseOpen(true)}
              >
                <Megaphone className="h-3.5 w-3.5" /> Release grades ({data.releasableCount})
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Students"
          value={data.totalStudents}
          icon={<Users className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Submitted"
          value={data.submittedCount}
          icon={<ClipboardList className="h-5 w-5" />}
          accent="cyan"
        />
        <StatCard
          label="Graded"
          value={data.gradedCount}
          icon={<ClipboardCheck className="h-5 w-5" />}
          accent="ink"
        />
        <StatCard
          label="Released"
          value={data.releasedCount}
          icon={<Megaphone className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {!data.canWrite ? (
        <GlassCard className="p-4">
          <p className="text-sm leading-relaxed">
            You can view these submissions because the assignment belongs to your department, but
            only the assigned faculty member can grade or release.
          </p>
        </GlassCard>
      ) : null}

      {data.rows.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No students enrolled in this class yet — there is nobody to grade.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-4">
          {data.rows.map((row) => (
            <GlassCard key={row.studentId} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold">
                    {row.studentName}
                    {row.rollNumber ? (
                      <span className="text-muted-foreground font-normal"> · {row.rollNumber}</span>
                    ) : null}
                  </h3>
                  <p className="text-muted-foreground text-xs">
                    {row.submittedAt
                      ? `Submitted ${formatWallClockDate(row.submittedAt, { day: 'numeric', month: 'short', year: 'numeric' })}${row.isLate ? ' (late)' : ''}`
                      : 'Not submitted yet'}
                    {row.fileName ? ` · ${row.fileName}` : ''}
                    {row.grade
                      ? ` · Grade: ${row.grade.marks !== null ? `${row.grade.marks}/${row.grade.totalMarks ?? '—'}` : ''}${row.grade.marks !== null && row.grade.gradeLetter ? ' · ' : ''}${row.grade.gradeLetter ?? ''}`
                      : ''}
                  </p>
                </div>
                <Badge variant="outline" className={cn(statusStyle[row.status])}>
                  {statusLabel[row.status]}
                </Badge>
              </div>
              <div className="mt-4">
                <GradeRowForm row={row} totalMarks={a.totalMarks} canWrite={data.canWrite} />
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <Dialog open={releaseOpen} onOpenChange={setReleaseOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Release {data.releasableCount} grade(s)?</DialogTitle>
            <DialogDescription>
              Every graded student will see their marks and feedback, and the grades will count
              toward GPA. Grades can still be corrected afterwards.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Not yet</DialogClose>
            <Button
              onClick={() => {
                setReleaseOpen(false)
                release()
              }}
            >
              Release grades
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
