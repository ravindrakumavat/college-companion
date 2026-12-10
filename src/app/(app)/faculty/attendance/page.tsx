import { requireAuth } from '@/lib/auth-server'
import { getFacultyLectures, getFacultyScope } from '@/lib/faculty-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { FacultyAttendanceListView } from './faculty-attendance-list-view'

export default async function FacultyAttendancePage() {
  const ctx = await requireAuth('/faculty/attendance')
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
  }
  const lectures = await getFacultyLectures(scope)
  return (
    <FacultyAttendanceListView
      lectures={lectures}
      canCreate={scope.ownKeys.length > 0}
      termName={scope.term.name}
    />
  )
}
