import { requireAuth } from '@/lib/auth-server'
import { getFacultyScope } from '@/lib/faculty-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { AssignmentForm } from '../assignment-form'

export default async function NewAssignmentPage() {
  const ctx = await requireAuth('/faculty/assignments/new')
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
  // Creating needs a class of the caller's own — an HoD who does not
  // teach has none, so the form would have nothing to offer.
  const classes = scope.assignments
    .filter((a) => scope.ownKeys.includes(`${a.subjectId}:${a.sectionId}`))
    .map((a) => ({
      subjectId: a.subjectId,
      subjectCode: a.subjectCode,
      subjectName: a.subjectName,
      sectionId: a.sectionId,
      sectionName: a.sectionName,
    }))
  if (classes.length === 0) {
    return (
      <FacultyOnlyNotice
        reason="no-scope"
        description="Assignments are scoped to your assigned classes."
      />
    )
  }
  return <AssignmentForm mode="create" classes={classes} />
}
