'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { createAssignment, updateAssignment } from '@/lib/actions/faculty'
import { runAction } from '@/lib/run-action'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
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

export type AssignmentClassOption = {
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
}

export type AssignmentFormInitial = {
  title: string
  description: string
  /** ISO string; the form shows its UTC wall-clock part. */
  dueDate: string
  totalMarks: number | null
  rubric: string | null
  allowLate: boolean
  resubmissionAllowed: boolean
  subjectId: string
  sectionId: string
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED'
}

// One form for creating and editing. A draft may change anything; a
// published assignment freezes title, class and total marks — those
// fields render disabled with hidden inputs carrying their stored
// values, so the server's frozen-field check sees exactly what the
// form shows. The class picker only ever offers the caller's own
// classes; the server re-checks the pair.
export function AssignmentForm({
  mode,
  classes,
  assignmentId,
  initial,
}: {
  mode: 'create' | 'edit'
  classes: AssignmentClassOption[]
  assignmentId?: string
  initial?: AssignmentFormInitial
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const isPublished = mode === 'edit' && initial?.status !== 'DRAFT'
  const [classKey, setClassKey] = useState(
    initial ? `${initial.subjectId}:${initial.sectionId}` : '',
  )

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const [subjectId, sectionId] = classKey.split(':')
    if (subjectId) fd.set('subjectId', subjectId)
    if (sectionId) fd.set('sectionId', sectionId)
    if (mode === 'edit' && assignmentId) fd.set('assignmentId', assignmentId)
    startTransition(async () => {
      await runAction(
        () => (mode === 'create' ? createAssignment(fd) : updateAssignment(fd)),
        (res) => {
          toast.success(res.message)
          router.push('/faculty/assignments')
        },
      )
    })
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <PageHeader
        eyebrow="Faculty · Assignments"
        title={mode === 'create' ? 'New assignment' : (initial?.title ?? 'Edit assignment')}
        description={
          mode === 'create'
            ? 'It will be saved as a draft — publish it when it is ready for students.'
            : isPublished
              ? 'Published — only the description and due date can be changed.'
              : 'Draft — everything can still be changed.'
        }
        actions={
          <Button type="submit" size="sm" disabled={isPending || (mode === 'create' && !classKey)}>
            {isPending ? 'Saving…' : mode === 'create' ? 'Save draft' : 'Save changes'}
          </Button>
        }
      />

      <GlassCard className="space-y-5 p-6">
        <div className="space-y-2">
          <Label htmlFor="class">Class</Label>
          {isPublished ? (
            <>
              <p className="text-sm">
                {(() => {
                  const c = classes.find((x) => `${x.subjectId}:${x.sectionId}` === classKey)
                  return c ? `${c.subjectName} (${c.subjectCode}) · Section ${c.sectionName}` : '—'
                })()}
              </p>
              <p className="text-muted-foreground text-xs">
                The class is frozen once the assignment is published.
              </p>
            </>
          ) : (
            <Select
              value={classKey}
              onValueChange={(v) => setClassKey(v ?? '')}
              items={classes.map((c) => ({
                value: `${c.subjectId}:${c.sectionId}`,
                label: `${c.subjectName} (${c.subjectCode}) · Section ${c.sectionName}`,
              }))}
            >
              <SelectTrigger id="class">
                <SelectValue placeholder="Choose a class" />
              </SelectTrigger>
              <SelectContent>
                {classes.map((c) => (
                  <SelectItem
                    key={`${c.subjectId}:${c.sectionId}`}
                    value={`${c.subjectId}:${c.sectionId}`}
                  >
                    {c.subjectName} ({c.subjectCode}) · Section {c.sectionName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            name="title"
            required
            maxLength={200}
            defaultValue={initial?.title ?? ''}
            disabled={isPublished}
            placeholder="e.g. Lex & Yacc parser implementation"
          />
          {isPublished ? <input type="hidden" name="title" value={initial?.title ?? ''} /> : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            name="description"
            required
            maxLength={5000}
            rows={4}
            defaultValue={initial?.description ?? ''}
            placeholder="What should students do, and what does a good submission look like?"
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="dueDate">Due date</Label>
            <Input
              id="dueDate"
              name="dueDate"
              type="datetime-local"
              required
              defaultValue={initial?.dueDate.slice(0, 16) ?? ''}
            />
            <p className="text-muted-foreground text-xs">
              The deadline in your college&apos;s time — late submissions are judged against it.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="totalMarks">Total marks (optional)</Label>
            <Input
              id="totalMarks"
              name="totalMarks"
              type="number"
              min={1}
              max={10000}
              step={1}
              defaultValue={initial?.totalMarks ?? ''}
              disabled={isPublished}
              placeholder="e.g. 100"
            />
            <p className="text-muted-foreground text-xs">
              {isPublished
                ? 'Total marks are frozen once the assignment is published.'
                : 'Leave empty to grade by letter only.'}
            </p>
            {isPublished ? (
              <input
                type="hidden"
                name="totalMarks"
                value={initial?.totalMarks == null ? '' : String(initial.totalMarks)}
              />
            ) : null}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="rubric">Rubric (optional)</Label>
          <Textarea
            id="rubric"
            name="rubric"
            maxLength={5000}
            rows={3}
            defaultValue={initial?.rubric ?? ''}
            disabled={isPublished}
            placeholder="How the work is marked — shown to students with the assignment."
          />
          {isPublished ? <input type="hidden" name="rubric" value={initial?.rubric ?? ''} /> : null}
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="allowLate"
              defaultChecked={initial?.allowLate ?? false}
              disabled={isPublished}
              className="accent-primary h-4 w-4"
            />
            Allow late submissions
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="resubmissionAllowed"
              defaultChecked={initial?.resubmissionAllowed ?? false}
              disabled={isPublished}
              className="accent-primary h-4 w-4"
            />
            Allow resubmission
          </label>
        </div>
        {isPublished ? (
          <>
            {initial?.allowLate ? <input type="hidden" name="allowLate" value="on" /> : null}
            {initial?.resubmissionAllowed ? (
              <input type="hidden" name="resubmissionAllowed" value="on" />
            ) : null}
          </>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="file">Attached file (optional)</Label>
          <Input
            id="file"
            name="file"
            type="file"
            accept=".pdf,.doc,.docx,.ppt,.pptx,.zip,.png,.jpg,.jpeg"
          />
          <p className="text-muted-foreground text-xs">
            PDF, Word, PowerPoint, ZIP or image, up to 10 MB. Students in the section can download
            it once the assignment is published. Files are labelled “Not scanned for viruses yet”.
          </p>
        </div>
      </GlassCard>
    </form>
  )
}
