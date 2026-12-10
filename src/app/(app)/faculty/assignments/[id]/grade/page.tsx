import { requireAuth } from '@/lib/auth-server'
import { getFacultyAssignmentForGrade, getFacultyScope } from '@/lib/faculty-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { GradeView } from './grade-view'

export default async function GradeAssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await requireAuth(`/faculty/assignments/${id}/grade`)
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
  const data = await getFacultyAssignmentForGrade(ctx, scope, id)
  if (!data) {
    return (
      <FacultyOnlyNotice
        reason="no-scope"
        description="Assignments are scoped to your assigned classes."
      />
    )
  }
  return <GradeView data={data} />
}
