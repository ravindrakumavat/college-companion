import { requireAuth } from '@/lib/auth-server'
import { getFacultyAssignmentDetail, getFacultyScope } from '@/lib/faculty-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Badge } from '@/components/ui/badge'
import Link from 'next/link'
import { cn, formatWallClockDate } from '@/lib/utils'
import { buttonVariants } from '@/components/ui/button'
import { AssignmentForm } from '../../assignment-form'
import { AssignmentStatusActions } from '../../assignment-status-actions'
import { AssignmentFilesEditor } from './assignment-files-editor'

const statusStyle: Record<string, string> = {
  DRAFT: 'bg-muted text-muted-foreground border-border',
  PUBLISHED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  CLOSED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

export default async function EditAssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await requireAuth(`/faculty/assignments/${id}/edit`)
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return (
      <FacultyOnlyNotice
        reason="not-faculty"
        description="Assignments are scoped to your assigned classes."
      />
    )
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return (
      <FacultyOnlyNotice
        reason="no-term"
        description="Assignments are scoped to your assigned classes."
      />
    )
  }
  const detail = await getFacultyAssignmentDetail(ctx, scope, id)
  if (!detail) {
    return (
      <FacultyOnlyNotice
        reason="no-scope"
        description="Assignments are scoped to your assigned classes."
      />
    )
  }

  const classes = scope.assignments
    .filter((a) => scope.ownKeys.includes(`${a.subjectId}:${a.sectionId}`))
    .map((a) => ({
      subjectId: a.subjectId,
      subjectCode: a.subjectCode,
      subjectName: a.subjectName,
      sectionId: a.sectionId,
      sectionName: a.sectionName,
    }))

  // HoD (or a co-assigned viewer without write access): read-only.
  if (!detail.canWrite) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Faculty · Assignments"
          title={detail.title}
          description={`${detail.subjectName} (${detail.subjectCode}) · Section ${detail.sectionName ?? '—'} · ${detail.status === 'DRAFT' ? 'Draft' : detail.status === 'PUBLISHED' ? 'Published' : 'Closed'}`}
          actions={
            <Link
              href={`/faculty/assignments/${detail.id}/grade`}
              className={cn(buttonVariants({ size: 'sm' }))}
            >
              View submissions
            </Link>
          }
        />
        <GlassCard className="space-y-3 p-6">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className={cn(statusStyle[detail.status])}>
              {detail.status === 'DRAFT'
                ? 'Draft'
                : detail.status === 'PUBLISHED'
                  ? 'Published'
                  : 'Closed'}
            </Badge>
            <span className="text-muted-foreground text-sm">
              Due{' '}
              {formatWallClockDate(detail.dueDate, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
              {detail.totalMarks !== null ? ` · ${detail.totalMarks} marks` : ' · Letter only'}
            </span>
          </div>
          <p className="text-sm leading-relaxed">{detail.description}</p>
          {detail.rubric ? (
            <p className="text-muted-foreground text-sm leading-relaxed">
              <span className="text-foreground font-medium">Rubric: </span>
              {detail.rubric}
            </p>
          ) : null}
          <p className="text-muted-foreground text-sm">
            Created by {detail.createdByName ?? '—'} · Late submissions{' '}
            {detail.allowLate ? 'allowed' : 'not allowed'} · Resubmission{' '}
            {detail.resubmissionAllowed ? 'allowed' : 'not allowed'}
          </p>
        </GlassCard>
        <AssignmentFilesEditor
          assignmentId={detail.id}
          files={detail.files}
          canRemove={false}
          canDownload={false}
        />
        <p className="text-muted-foreground text-sm">
          You can view this assignment because it belongs to your department, but only the assigned
          faculty member can edit it.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <AssignmentStatusActions
          assignmentId={detail.id}
          status={detail.status}
          title={detail.title}
        />
        <Link
          href={`/faculty/assignments/${detail.id}/grade`}
          className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}
        >
          Grade submissions
        </Link>
      </div>
      <AssignmentForm
        mode="edit"
        classes={classes}
        assignmentId={detail.id}
        initial={{
          title: detail.title,
          description: detail.description,
          dueDate: detail.dueDate,
          totalMarks: detail.totalMarks,
          rubric: detail.rubric,
          allowLate: detail.allowLate,
          resubmissionAllowed: detail.resubmissionAllowed,
          subjectId: detail.subjectId,
          sectionId: detail.sectionId ?? '',
          status: detail.status,
        }}
      />
      <AssignmentFilesEditor assignmentId={detail.id} files={detail.files} canRemove canDownload />
    </div>
  )
}
