import { requireAuth } from '@/lib/auth-server'
import { getAttendanceData, getStudentScope } from '@/lib/student-data'
import { StudentOnlyNotice, studentNoticeReason } from '@/components/shared/student-only-notice'
import { AttendanceView } from './attendance-view'

export default async function AttendancePage() {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return <StudentOnlyNotice reason={studentNoticeReason(ctx)} />
  }
  const data = await getAttendanceData(ctx, scope)
  return <AttendanceView data={data} />
}
