'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Pencil, Play, Plus, Search, Trash2 } from 'lucide-react'

import type {
  BatchRow,
  DepartmentRow,
  ProgrammeRow,
  SectionRow,
  StructureAssignmentRow,
  StructureData,
  SubjectRow,
  TermRow,
} from '@/lib/admin-data'
import {
  activateTerm,
  deleteBatch,
  deleteDepartment,
  deleteFacultyAssignment,
  deleteProgramme,
  deleteSection,
  deleteSubject,
  deleteTerm,
} from '@/lib/actions/admin'
import { runAction } from '@/lib/run-action'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EntityFormDialog, type FormTarget } from './structure-forms'

type DependentPart = { count: number; one: string; many: string }

function refusalText(label: string, parts: DependentPart[]): string | null {
  const present = parts
    .filter((p) => p.count > 0)
    .map((p) => `${p.count} ${p.count === 1 ? p.one : p.many}`)
  if (present.length === 0) return null
  const joined =
    present.length === 1
      ? present[0]
      : `${present.slice(0, -1).join(', ')} and ${present[present.length - 1]}`
  return `Cannot delete — ${joined} depend on this ${label}.`
}

const SUBJECT_COLOR_DOT: Record<string, string> = {
  sky: 'bg-neutral-900',
  teal: 'bg-neutral-700',
  // Legacy rows stored before the Sentinel palette swap.
  violet: 'bg-neutral-700',
  emerald: 'bg-neutral-500',
  amber: 'bg-neutral-400',
  rose: 'bg-neutral-600',
  cyan: 'bg-neutral-300',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

type DeleteTarget = {
  kind: 'department' | 'programme' | 'batch' | 'section' | 'term' | 'subject' | 'assignment'
  id: string
  label: string
  /** The refusal text when the row cannot be deleted, else null. */
  refusal: string | null
}

const DELETE_ACTIONS = {
  department: deleteDepartment,
  programme: deleteProgramme,
  batch: deleteBatch,
  section: deleteSection,
  term: deleteTerm,
  subject: deleteSubject,
  assignment: deleteFacultyAssignment,
} as const

function SectionCard({
  title,
  count,
  hint,
  canWrite,
  onNew,
  newLabel,
  children,
  empty,
}: {
  title: string
  count: number
  hint?: string
  canWrite: boolean
  onNew?: () => void
  newLabel?: string
  children: React.ReactNode
  empty: string
}) {
  return (
    <GlassCard className="p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            {title} <span className="text-muted-foreground font-normal">({count})</span>
          </h2>
          {hint ? <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p> : null}
        </div>
        {canWrite && onNew ? (
          <Button size="sm" variant="outline" onClick={onNew}>
            <Plus className="h-3.5 w-3.5" /> {newLabel ?? `New ${title.slice(0, -1)}`}
          </Button>
        ) : null}
      </div>
      {count === 0 ? (
        <p className="text-muted-foreground text-sm">{empty}</p>
      ) : (
        <ul className="divide-border divide-y">{children}</ul>
      )}
    </GlassCard>
  )
}

function RowActions({
  canWrite,
  onEdit,
  onDelete,
}: {
  canWrite: boolean
  /** Absent when the row has no edit form — assignments are
   * delete + recreate, so they pass none. */
  onEdit?: () => void
  onDelete: () => void
}) {
  if (!canWrite) return null
  return (
    <span className="flex shrink-0 items-center gap-1">
      {onEdit ? (
        <Button size="sm" variant="ghost" onClick={onEdit} aria-label="Edit">
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" onClick={onDelete} aria-label="Delete">
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </span>
  )
}

// Structure management (Phase 2, A1). One page, one section per
// entity — the admin works across them in one sitting. Delete
// dialogs show the dependent counts up front (the same numbers the
// server re-checks), and the Delete button is disabled while anything
// depends on the row. HoD sees the same page read-only: no buttons,
// no dialogs.
export function StructureView({
  data,
  canWrite,
  departmentName,
  isHod,
  filters,
}: {
  data: StructureData
  canWrite: boolean
  departmentName: string | null
  isHod: boolean
  filters: { q: string }
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const { q, setQ } = useFilterParams(filters.q)
  const [formTarget, setFormTarget] = useState<FormTarget | null>(null)
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null)

  const runDelete = (target: DeleteTarget) => {
    const fd = new FormData()
    fd.set('id', target.id)
    startTransition(async () => {
      await runAction(
        () => DELETE_ACTIONS[target.kind](fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const runActivate = (termId: string) => {
    const fd = new FormData()
    fd.set('id', termId)
    startTransition(async () => {
      await runAction(
        () => activateTerm(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const askDelete = (target: DeleteTarget) => setDeleting(target)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Structure"
        description={
          isHod
            ? `Your department's structure — read-only. Changes are made by your college admin.`
            : 'Departments, programmes, batches, sections, terms, subjects and faculty assignments — everything a term is built from.'
        }
      />

      {isHod && !departmentName ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No department is assigned to your account, so there is no structure to show. Ask your
            college admin to assign you a department.
          </p>
        </GlassCard>
      ) : null}

      <div className="relative min-w-0 sm:max-w-xs">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search subjects and assignments"
          aria-label="Search subjects and assignments"
          className="pl-9"
        />
      </div>

      <SectionCard
        title="Departments"
        count={data.departments.length}
        canWrite={canWrite}
        onNew={() => setFormTarget({ kind: 'department' })}
        empty="No departments yet. Create the first one — subjects and users hang off it."
      >
        {data.departments.map((d: DepartmentRow) => (
          <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0">
              <span className="font-medium">{d.name}</span>
              {' · '}
              <span className="text-muted-foreground">{d.code}</span>
              <span className="text-muted-foreground block text-xs sm:inline">
                {' '}
                — {d.counts.subjects} subjects · {d.counts.programmes} programmes · {d.counts.users}{' '}
                users
              </span>
            </span>
            <RowActions
              canWrite={canWrite}
              onEdit={() => setFormTarget({ kind: 'department', row: d })}
              onDelete={() =>
                askDelete({
                  kind: 'department',
                  id: d.id,
                  label: `department ${d.code}`,
                  refusal: refusalText('department', [
                    { count: d.counts.programmes, one: 'programme', many: 'programmes' },
                    { count: d.counts.subjects, one: 'subject', many: 'subjects' },
                    { count: d.counts.users, one: 'user', many: 'users' },
                  ]),
                })
              }
            />
          </li>
        ))}
      </SectionCard>

      <SectionCard
        title="Programmes"
        count={data.programmes.length}
        canWrite={canWrite}
        onNew={() => setFormTarget({ kind: 'programme' })}
        empty="No programmes yet. A programme groups batches under a department."
      >
        {data.programmes.map((p: ProgrammeRow) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0">
              <span className="font-medium">{p.name}</span>
              {' · '}
              <span className="text-muted-foreground">{p.code}</span>
              <span className="text-muted-foreground block text-xs sm:inline">
                {' '}
                — {p.departmentName}
                {p.durationYears ? ` · ${p.durationYears} years` : ''} · {p.counts.batches} batches
              </span>
            </span>
            <RowActions
              canWrite={canWrite}
              onEdit={() => setFormTarget({ kind: 'programme', row: p })}
              onDelete={() =>
                askDelete({
                  kind: 'programme',
                  id: p.id,
                  label: `programme ${p.code}`,
                  refusal: refusalText('programme', [
                    { count: p.counts.batches, one: 'batch', many: 'batches' },
                  ]),
                })
              }
            />
          </li>
        ))}
      </SectionCard>

      <SectionCard
        title="Batches"
        count={data.batches.length}
        canWrite={canWrite}
        onNew={() => setFormTarget({ kind: 'batch' })}
        newLabel="New batch"
        empty="No batches yet. A batch is a cohort year range, like 2021-2025."
      >
        {data.batches.map((b: BatchRow) => (
          <li key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0">
              <span className="font-medium">{b.name}</span>
              <span className="text-muted-foreground block text-xs sm:inline">
                {' '}
                — {b.programmeName} · {b.counts.sections} sections · {b.counts.enrolments}{' '}
                enrolments
              </span>
            </span>
            <RowActions
              canWrite={canWrite}
              onEdit={() => setFormTarget({ kind: 'batch', row: b })}
              onDelete={() =>
                askDelete({
                  kind: 'batch',
                  id: b.id,
                  label: `batch ${b.name}`,
                  refusal: refusalText('batch', [
                    { count: b.counts.sections, one: 'section', many: 'sections' },
                    { count: b.counts.enrolments, one: 'enrolment', many: 'enrolments' },
                  ]),
                })
              }
            />
          </li>
        ))}
      </SectionCard>

      <SectionCard
        title="Sections"
        count={data.sections.length}
        canWrite={canWrite}
        onNew={() => setFormTarget({ kind: 'section' })}
        empty="No sections yet. A section is a class group inside a batch, like A."
      >
        {data.sections.map((s: SectionRow) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0">
              <span className="font-medium">Section {s.name}</span>
              <span className="text-muted-foreground block text-xs sm:inline">
                {' '}
                — batch {s.batchName} · {s.counts.enrolments} enrolments ·{' '}
                {s.counts.facultyAssignments} assignments
              </span>
            </span>
            <RowActions
              canWrite={canWrite}
              onEdit={() => setFormTarget({ kind: 'section', row: s })}
              onDelete={() =>
                askDelete({
                  kind: 'section',
                  id: s.id,
                  label: `section ${s.name}`,
                  refusal: refusalText('section', [
                    { count: s.counts.enrolments, one: 'enrolment', many: 'enrolments' },
                    {
                      count: s.counts.facultyAssignments,
                      one: 'faculty assignment',
                      many: 'faculty assignments',
                    },
                    {
                      count: s.counts.attendanceSessions,
                      one: 'attendance session',
                      many: 'attendance sessions',
                    },
                    { count: s.counts.assignments, one: 'assignment', many: 'assignments' },
                    {
                      count: s.counts.timetableSlots,
                      one: 'timetable slot',
                      many: 'timetable slots',
                    },
                    { count: s.counts.files, one: 'file', many: 'files' },
                  ]),
                })
              }
            />
          </li>
        ))}
      </SectionCard>

      <SectionCard
        title="Terms"
        count={data.terms.length}
        hint="Terms may overlap in dates — only the active flag is exclusive."
        canWrite={canWrite}
        onNew={() => setFormTarget({ kind: 'term' })}
        empty="No terms yet. Create one and activate it — students and faculty see nothing until a term is active."
      >
        {data.terms.map((t: TermRow) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0">
              <span className="font-medium">{t.name}</span>
              {' · '}
              <span className="text-muted-foreground">
                {t.type === 'SEMESTER' ? 'Semester' : 'Trimester'} · {formatDate(t.startDate)} —{' '}
                {formatDate(t.endDate)}
              </span>
              <span className="text-muted-foreground block text-xs sm:inline">
                {' '}
                — {t.counts.subjects} subjects · {t.counts.assignments} assignments
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {t.isActive ? (
                <Badge
                  variant="outline"
                  className="border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                >
                  Active
                </Badge>
              ) : canWrite ? (
                <Button size="sm" variant="outline" onClick={() => runActivate(t.id)}>
                  <Play className="h-3.5 w-3.5" /> Activate
                </Button>
              ) : null}
              <RowActions
                canWrite={canWrite}
                onEdit={() => setFormTarget({ kind: 'term', row: t })}
                onDelete={() =>
                  askDelete({
                    kind: 'term',
                    id: t.id,
                    label: `term ${t.name}`,
                    refusal: t.isActive
                      ? 'Cannot delete — this is the active term. Activate another term first.'
                      : refusalText('term', [
                          { count: t.counts.subjects, one: 'subject', many: 'subjects' },
                          { count: t.counts.enrolments, one: 'enrolment', many: 'enrolments' },
                          {
                            count: t.counts.facultyAssignments,
                            one: 'faculty assignment',
                            many: 'faculty assignments',
                          },
                          {
                            count: t.counts.attendanceSessions,
                            one: 'attendance session',
                            many: 'attendance sessions',
                          },
                          { count: t.counts.assignments, one: 'assignment', many: 'assignments' },
                          {
                            count: t.counts.timetableSlots,
                            one: 'timetable slot',
                            many: 'timetable slots',
                          },
                        ]),
                  })
                }
              />
            </span>
          </li>
        ))}
      </SectionCard>

      <SectionCard
        title="Subjects"
        count={data.subjects.length}
        hint="Search above filters this list."
        canWrite={canWrite}
        onNew={() => setFormTarget({ kind: 'subject' })}
        empty="No subjects yet — or none match the search."
      >
        {data.subjects.map((s: SubjectRow) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              {s.color ? (
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${SUBJECT_COLOR_DOT[s.color] ?? 'bg-neutral-400'}`}
                />
              ) : null}
              <span className="min-w-0">
                <span className="font-medium">{s.code}</span>
                {' — '}
                <span>{s.name}</span>
                <span className="text-muted-foreground block text-xs sm:inline">
                  {' '}
                  — {s.departmentName} · {s.termName}
                  {s.credits ? ` · ${s.credits} credits` : ''} · {s.counts.enrolments} enrolments
                </span>
              </span>
            </span>
            <RowActions
              canWrite={canWrite}
              onEdit={() => setFormTarget({ kind: 'subject', row: s })}
              onDelete={() =>
                askDelete({
                  kind: 'subject',
                  id: s.id,
                  label: `subject ${s.code}`,
                  refusal: refusalText('subject', [
                    { count: s.counts.enrolments, one: 'enrolment', many: 'enrolments' },
                    {
                      count: s.counts.facultyAssignments,
                      one: 'faculty assignment',
                      many: 'faculty assignments',
                    },
                    {
                      count: s.counts.attendanceSessions,
                      one: 'attendance session',
                      many: 'attendance sessions',
                    },
                    { count: s.counts.assignments, one: 'assignment', many: 'assignments' },
                    { count: s.counts.notes, one: 'note', many: 'notes' },
                    {
                      count: s.counts.timetableSlots,
                      one: 'timetable slot',
                      many: 'timetable slots',
                    },
                  ]),
                })
              }
            />
          </li>
        ))}
      </SectionCard>

      <SectionCard
        title="Faculty assignments"
        count={data.assignments.length}
        hint="Who teaches which subject, in which section, in which term. Search above filters this list."
        canWrite={canWrite}
        onNew={() => setFormTarget({ kind: 'assignment' })}
        newLabel="New assignment"
        empty="No assignments yet — or none match the search. Assign a faculty member to a subject and section."
      >
        {data.assignments.map((a: StructureAssignmentRow) => (
          <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0">
              <span className="font-medium">{a.facultyName}</span>
              {' — '}
              <span>
                {a.subjectName} ({a.subjectCode}) · Section {a.sectionName}
              </span>
              <span className="text-muted-foreground block text-xs sm:inline"> — {a.termName}</span>
            </span>
            <RowActions
              canWrite={canWrite}
              onDelete={() =>
                askDelete({
                  kind: 'assignment',
                  id: a.id,
                  label: `assignment of ${a.facultyName} to ${a.subjectCode}`,
                  refusal: null,
                })
              }
            />
          </li>
        ))}
      </SectionCard>

      <EntityFormDialog
        target={formTarget}
        data={data}
        open={formTarget !== null}
        onOpenChange={(open) => {
          if (!open) setFormTarget(null)
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={deleting ? `Delete ${deleting.label}?` : 'Delete?'}
        description={
          deleting
            ? (deleting.refusal ??
              'This will permanently remove it. Attendance, grades and complaints are never deleted with it — this only removes the structure row.')
            : undefined
        }
        confirmLabel="Delete"
        destructive
        confirmDisabled={!!deleting?.refusal}
        onConfirm={() => {
          if (deleting) runDelete(deleting)
        }}
      />
    </div>
  )
}
