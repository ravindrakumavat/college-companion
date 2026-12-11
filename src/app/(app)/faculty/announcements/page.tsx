import { requireAuth } from '@/lib/auth-server'
import { getAdminScope } from '@/lib/admin-data'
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
  const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD') && !isAdmin) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const params = await searchParams
  const filter = {
    q: typeof params.q === 'string' ? params.q.trim() || undefined : undefined,
    page: parsePageParam(params.page),
  }

  // College admins post college-wide announcements (F3) but hold no
  // faculty scope: no classes, college scope only, may pin. The
  // postAnnouncement action enforces the same rule server-side.
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    const adminScope = await getAdminScope(ctx)
    if (!adminScope) {
      return <FacultyOnlyNotice reason="not-faculty" />
    }
    const data = await getFacultyAnnouncements(ctx, adminScope, filter)
    return (
      <FacultyAnnouncementsView
        data={data}
        classes={[]}
        subjects={[]}
        canPostDepartment={false}
        departmentName={null}
        canPostCollege
        canPin
        isAdmin
        termName={adminScope.collegeName}
        filters={{ q: filter.q ?? '' }}
      />
    )
  }

  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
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
      canPostCollege={isAdmin}
      canPin={scope.isHod || isAdmin}
      isAdmin={isAdmin}
      termName={scope.term.name}
      filters={{ q: filter.q ?? '' }}
    />
  )
}
