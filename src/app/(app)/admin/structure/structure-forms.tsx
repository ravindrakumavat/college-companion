'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import type {
  BatchRow,
  DepartmentRow,
  ProgrammeRow,
  SectionRow,
  StructureData,
  SubjectRow,
  TermRow,
} from '@/lib/admin-data'
import {
  createBatch,
  createDepartment,
  createFacultyAssignment,
  createProgramme,
  createSection,
  createSubject,
  createTerm,
  updateBatch,
  updateDepartment,
  updateProgramme,
  updateSection,
  updateSubject,
  updateTerm,
} from '@/lib/actions/admin'
import { runAction } from '@/lib/run-action'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export type FormTarget =
  | { kind: 'department'; row?: DepartmentRow }
  | { kind: 'programme'; row?: ProgrammeRow }
  | { kind: 'batch'; row?: BatchRow }
  | { kind: 'section'; row?: SectionRow }
  | { kind: 'term'; row?: TermRow }
  | { kind: 'subject'; row?: SubjectRow }
  | { kind: 'assignment' }

const KIND_LABEL: Record<FormTarget['kind'], string> = {
  department: 'Department',
  programme: 'Programme',
  batch: 'Batch',
  section: 'Section',
  term: 'Term',
  subject: 'Subject',
  assignment: 'Faculty assignment',
}

const SUBJECT_COLORS = ['sky', 'violet', 'emerald', 'amber', 'rose', 'cyan'] as const

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  )
}

// One create/edit dialog for every structure entity. Text and date
// inputs post through FormData; the UI Selects keep their value in
// state (they render no native input) and are written into the
// FormData on submit — the same pattern as the faculty assignment
// form. Every value is re-checked server-side.
function EntityForm({
  target,
  data,
  onDone,
}: {
  target: FormTarget
  data: StructureData
  onDone: () => void
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const isEdit = 'row' in target && target.row !== undefined

  const [departmentId, setDepartmentId] = useState(
    target.kind === 'programme' && target.row ? target.row.departmentId : '',
  )
  const [programmeId, setProgrammeId] = useState(
    target.kind === 'batch' && target.row ? target.row.programmeId : '',
  )
  const [batchId, setBatchId] = useState(
    target.kind === 'section' && target.row ? target.row.batchId : '',
  )
  // Only the assignment form uses this (the subject form keeps its
  // own subjectTermId state). It starts empty for every create.
  const [termId, setTermId] = useState('')
  const [subjectDepartmentId, setSubjectDepartmentId] = useState(
    target.kind === 'subject' && target.row ? target.row.departmentId : '',
  )
  const [subjectTermId, setSubjectTermId] = useState(
    target.kind === 'subject' && target.row ? target.row.termId : '',
  )
  // 'none' is the sentinel for "no colour" — the Select cannot carry
  // an empty-string item, so submit maps it back to ''.
  const [color, setColor] = useState(
    target.kind === 'subject' && target.row ? (target.row.color ?? 'none') : 'none',
  )
  // A stored non-seed colour (e.g. from CSV import) is offered back
  // as an option, so saving the subject without changes works — the
  // server grandfathers the stored colour on update.
  const existingColor = target.kind === 'subject' && target.row?.color ? target.row.color : null
  const colorOptions =
    existingColor && !(SUBJECT_COLORS as readonly string[]).includes(existingColor)
      ? [...SUBJECT_COLORS, existingColor]
      : SUBJECT_COLORS
  const [termType, setTermType] = useState(
    target.kind === 'term' && target.row ? target.row.type : 'SEMESTER',
  )
  const [facultyId, setFacultyId] = useState('')
  const [assignmentSubjectId, setAssignmentSubjectId] = useState('')
  const [assignmentSectionId, setAssignmentSectionId] = useState('')

  const assignmentSubjects =
    target.kind === 'assignment'
      ? data.subjectOptions.filter((s) => (termId ? s.termId === termId : true))
      : []

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const rowId = 'row' in target && target.row ? target.row.id : undefined
    if (rowId) fd.set('id', rowId)
    switch (target.kind) {
      case 'programme':
        fd.set('departmentId', departmentId)
        break
      case 'batch':
        fd.set('programmeId', programmeId)
        break
      case 'section':
        fd.set('batchId', batchId)
        break
      case 'term':
        fd.set('type', termType)
        break
      case 'subject':
        fd.set('departmentId', subjectDepartmentId)
        fd.set('termId', subjectTermId)
        fd.set('color', color === 'none' ? '' : color)
        break
      case 'assignment':
        fd.set('facultyId', facultyId)
        fd.set('subjectId', assignmentSubjectId)
        fd.set('sectionId', assignmentSectionId)
        fd.set('termId', termId)
        break
      default:
        break
    }
    const action = (() => {
      switch (target.kind) {
        case 'department':
          return isEdit ? updateDepartment : createDepartment
        case 'programme':
          return isEdit ? updateProgramme : createProgramme
        case 'batch':
          return isEdit ? updateBatch : createBatch
        case 'section':
          return isEdit ? updateSection : createSection
        case 'term':
          return isEdit ? updateTerm : createTerm
        case 'subject':
          return isEdit ? updateSubject : createSubject
        case 'assignment':
          return createFacultyAssignment
      }
    })()
    startTransition(async () => {
      await runAction(
        () => action(fd),
        (res) => {
          toast.success(res.message)
          onDone()
          router.refresh()
        },
      )
    })
  }

  const saveDisabled =
    isPending ||
    (target.kind === 'programme' && !departmentId) ||
    (target.kind === 'batch' && !programmeId) ||
    (target.kind === 'section' && !batchId) ||
    (target.kind === 'subject' && (!subjectDepartmentId || !subjectTermId)) ||
    (target.kind === 'assignment' &&
      (!facultyId || !termId || !assignmentSubjectId || !assignmentSectionId))

  const title = `${isEdit ? 'Edit' : 'New'} ${KIND_LABEL[target.kind].toLowerCase()}`

  return (
    <form onSubmit={submit} className="space-y-5">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {target.kind === 'assignment'
            ? 'Pick a faculty member, a subject, a section and a term. The same combination cannot be assigned twice.'
            : target.kind === 'term'
              ? 'Terms may overlap in dates — only the active flag is exclusive.'
              : undefined}
        </DialogDescription>
      </DialogHeader>

      {target.kind === 'department' ? (
        <>
          <Field label="Name">
            <Input
              name="name"
              defaultValue={target.row?.name ?? ''}
              placeholder="Computer Engineering"
            />
          </Field>
          <Field label="Code" hint="Upper-cased automatically.">
            <Input name="code" defaultValue={target.row?.code ?? ''} placeholder="COMP" />
          </Field>
        </>
      ) : null}

      {target.kind === 'programme' ? (
        <>
          <Field label="Name">
            <Input
              name="name"
              defaultValue={target.row?.name ?? ''}
              placeholder="B.E. Computer Engineering"
            />
          </Field>
          <Field label="Code" hint="Upper-cased automatically.">
            <Input name="code" defaultValue={target.row?.code ?? ''} placeholder="BE-COMP" />
          </Field>
          <Field label="Department">
            <Select
              value={departmentId}
              onValueChange={(v) => setDepartmentId(v ?? '')}
              items={data.departments.map((d) => ({
                value: d.id,
                label: `${d.name} (${d.code})`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a department" />
              </SelectTrigger>
              <SelectContent>
                {data.departments.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Duration (years)" hint="Optional.">
            <Input
              name="durationYears"
              type="number"
              min={1}
              max={10}
              defaultValue={target.row?.durationYears ?? ''}
              placeholder="4"
            />
          </Field>
        </>
      ) : null}

      {target.kind === 'batch' ? (
        <>
          <Field label="Name" hint="A cohort year range, like 2021-2025.">
            <Input name="name" defaultValue={target.row?.name ?? ''} placeholder="2021-2025" />
          </Field>
          <Field label="Programme">
            <Select
              value={programmeId}
              onValueChange={(v) => setProgrammeId(v ?? '')}
              items={data.programmes.map((p) => ({
                value: p.id,
                label: `${p.name} (${p.code})`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a programme" />
              </SelectTrigger>
              <SelectContent>
                {data.programmes.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Start year">
              <Input
                name="startYear"
                type="number"
                min={2000}
                max={2100}
                defaultValue={target.row?.startYear ?? ''}
                placeholder="2021"
              />
            </Field>
            <Field label="End year" hint="Optional.">
              <Input
                name="endYear"
                type="number"
                min={2000}
                max={2100}
                defaultValue={target.row?.endYear ?? ''}
                placeholder="2025"
              />
            </Field>
          </div>
        </>
      ) : null}

      {target.kind === 'section' ? (
        <>
          <Field label="Name" hint="A class group inside a batch, like A.">
            <Input name="name" defaultValue={target.row?.name ?? ''} placeholder="A" />
          </Field>
          <Field label="Batch">
            <Select
              value={batchId}
              onValueChange={(v) => setBatchId(v ?? '')}
              items={data.batches.map((b) => ({
                value: b.id,
                label: `${b.name} · ${b.programmeName}`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a batch" />
              </SelectTrigger>
              <SelectContent>
                {data.batches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name} · {b.programmeName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </>
      ) : null}

      {target.kind === 'term' ? (
        <>
          <Field label="Name">
            <Input name="name" defaultValue={target.row?.name ?? ''} placeholder="Semester 6" />
          </Field>
          <Field label="Type">
            <Select
              value={termType}
              onValueChange={(v) => setTermType(v === 'TRIMESTER' ? 'TRIMESTER' : 'SEMESTER')}
              items={{ SEMESTER: 'Semester', TRIMESTER: 'Trimester' }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="SEMESTER">Semester</SelectItem>
                <SelectItem value="TRIMESTER">Trimester</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Start date">
              <Input
                name="startDate"
                type="date"
                defaultValue={target.row ? target.row.startDate.slice(0, 10) : ''}
              />
            </Field>
            <Field label="End date">
              <Input
                name="endDate"
                type="date"
                defaultValue={target.row ? target.row.endDate.slice(0, 10) : ''}
              />
            </Field>
          </div>
        </>
      ) : null}

      {target.kind === 'subject' ? (
        <>
          <Field label="Code" hint="Upper-cased automatically.">
            <Input name="code" defaultValue={target.row?.code ?? ''} placeholder="CSC601" />
          </Field>
          <Field label="Name">
            <Input
              name="name"
              defaultValue={target.row?.name ?? ''}
              placeholder="System Programming"
            />
          </Field>
          <Field label="Department">
            <Select
              value={subjectDepartmentId}
              onValueChange={(v) => setSubjectDepartmentId(v ?? '')}
              items={data.departments.map((d) => ({
                value: d.id,
                label: `${d.name} (${d.code})`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a department" />
              </SelectTrigger>
              <SelectContent>
                {data.departments.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Term">
            <Select
              value={subjectTermId}
              onValueChange={(v) => setSubjectTermId(v ?? '')}
              items={data.terms.map((t) => ({
                value: t.id,
                label: `${t.name}${t.isActive ? ' (active)' : ''}`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a term" />
              </SelectTrigger>
              <SelectContent>
                {data.terms.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                    {t.isActive ? ' (active)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Credits" hint="Optional, 1–12.">
              <Input
                name="credits"
                type="number"
                min={1}
                max={12}
                defaultValue={target.row?.credits ?? ''}
                placeholder="4"
              />
            </Field>
            <Field label="Colour" hint="Optional.">
              <Select
                value={color}
                onValueChange={(v) => setColor(v ?? '')}
                items={[
                  { value: 'none', label: 'None' },
                  ...colorOptions.map((c) => ({ value: c, label: c })),
                ]}
              >
                <SelectTrigger>
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {colorOptions.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </>
      ) : null}

      {target.kind === 'assignment' ? (
        <>
          <Field label="Faculty member">
            <Select
              value={facultyId}
              onValueChange={(v) => setFacultyId(v ?? '')}
              items={data.facultyOptions.map((f) => ({
                value: f.id,
                label: `${f.name} · ${f.email}`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a faculty member" />
              </SelectTrigger>
              <SelectContent>
                {data.facultyOptions.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name} · {f.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Term">
            <Select
              value={termId}
              onValueChange={(v) => {
                setTermId(v ?? '')
                setAssignmentSubjectId('')
              }}
              items={data.terms.map((t) => ({
                value: t.id,
                label: `${t.name}${t.isActive ? ' (active)' : ''}`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a term" />
              </SelectTrigger>
              <SelectContent>
                {data.terms.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                    {t.isActive ? ' (active)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Subject" hint="Filtered to the chosen term.">
            <Select
              value={assignmentSubjectId}
              onValueChange={(v) => setAssignmentSubjectId(v ?? '')}
              disabled={!termId}
              items={assignmentSubjects.map((s) => ({
                value: s.id,
                label: `${s.name} (${s.code})`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder={termId ? 'Choose a subject' : 'Choose a term first'} />
              </SelectTrigger>
              <SelectContent>
                {assignmentSubjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Section">
            <Select
              value={assignmentSectionId}
              onValueChange={(v) => setAssignmentSectionId(v ?? '')}
              items={data.sections.map((s) => ({
                value: s.id,
                label: `Section ${s.name} · ${s.batchName} · ${s.departmentCode}`,
              }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a section" />
              </SelectTrigger>
              <SelectContent>
                {data.sections.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    Section {s.name} · {s.batchName} · {s.departmentCode}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={saveDisabled}>
          {isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Create'}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function EntityFormDialog({
  target,
  data,
  open,
  onOpenChange,
}: {
  target: FormTarget | null
  data: StructureData
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // Keyed by target so the form state resets every time a different
  // row (or a fresh create) opens — stale select values from the last
  // edit must never leak into the next one.
  const key = target
    ? `${target.kind}:${'row' in target && target.row ? target.row.id : 'new'}`
    : 'closed'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {target ? (
          <EntityForm key={key} target={target} data={data} onDone={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
