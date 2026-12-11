import { requireAuth } from '@/lib/auth-server'
import { getFacultyAnnouncements, getFacultyScope } from '@/lib/faculty-data'
import { parsePageParam } from '@/lib/student-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { FacultyAnnouncementsView } from './faculty-announcements-view'

export default async function FacultyAnnouncementsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>
}) {
  const ctx = await requireAuth('/faculty/announcements')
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
  const data = await getFacultyAnnouncements(ctx, scope, filter)
  // Class picker offers the caller's scope: their own classes, plus
  // the department's for an HoD (the server checks the same scope).
  const classes = scope.assignments.map((a) => ({
    subjectId: a.subjectId,
    sectionId: a.sectionId,
    subjectCode: a.subjectCode,
    subjectName: a.subjectName,
    sectionName: a.sectionName,
  }))
  const subjects = [...new Map(classes.map((c) => [c.subjectId, c])).values()].map((c) => ({
    subjectId: c.subjectId,
    subjectCode: c.subjectCode,
    subjectName: c.subjectName,
  }))
  return (
    <FacultyAnnouncementsView
      data={data}
      classes={classes}
      subjects={subjects}
      canPostDepartment={scope.isHod && scope.department !== null}
      departmentName={scope.department?.name ?? null}
      canPin={scope.isHod}
      termName={scope.term.name}
      filters={{ q: filter.q ?? '' }}
    />
  )
}
