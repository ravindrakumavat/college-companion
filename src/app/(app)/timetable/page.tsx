import { requireAuth } from '@/lib/auth-server'
import { getStudentScope, getTimetableData } from '@/lib/student-data'
import { StudentOnlyNotice, studentNoticeReason } from '@/components/shared/student-only-notice'
import { TimetableView } from './timetable-view'

export default async function TimetablePage() {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return <StudentOnlyNotice reason={studentNoticeReason(ctx)} />
  }
  const data = await getTimetableData(ctx, scope)
  return <TimetableView data={data} />
}
