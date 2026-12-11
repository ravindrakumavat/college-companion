import { requireAuth } from '@/lib/auth-server'
import { assignmentKey, getFacultyNotes, getFacultyScope } from '@/lib/faculty-data'
import { parsePageParam } from '@/lib/student-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { FacultyNotesView } from './faculty-notes-view'

export default async function FacultyNotesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>
}) {
  const ctx = await requireAuth('/faculty/notes')
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
  }
  const params = await searchParams
  const filter = {
    q: typeof params.q === 'string' ? params.q.trim() || undefined : undefined,
    page: parsePageParam(params.page),
  }
  const data = await getFacultyNotes(ctx, scope, filter)
  // Upload is for the caller's own classes only — an HoD who does not
  // teach a class may view the department's sessions, not publish
  // notes for them.
  const ownClasses = scope.assignments
    .filter((a) => scope.ownKeys.includes(assignmentKey(a.subjectId, a.sectionId)))
    .map((a) => ({
      subjectId: a.subjectId,
      sectionId: a.sectionId,
      subjectCode: a.subjectCode,
      subjectName: a.subjectName,
      sectionName: a.sectionName,
    }))
  return (
    <FacultyNotesView
      data={data}
      classes={ownClasses}
      canUpload={ownClasses.length > 0}
      termName={scope.term.name}
      filters={{ q: filter.q ?? '' }}
    />
  )
}
