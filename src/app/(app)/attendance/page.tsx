import { requireAuth } from '@/lib/auth-server'
import { getAttendanceData, getStudentScope } from '@/lib/student-data'
import { StudentOnlyNotice } from '@/components/shared/student-only-notice'
import { AttendanceView } from './attendance-view'

export default async function AttendancePage() {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return (
      <StudentOnlyNotice reason={ctx.roles.includes('STUDENT') ? 'no-enrolment' : 'not-student'} />
    )
  }
  const data = await getAttendanceData(ctx, scope)
  return <AttendanceView data={data} />
}
