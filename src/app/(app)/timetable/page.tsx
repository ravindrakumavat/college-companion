import { requireAuth } from '@/lib/auth-server'
import { getStudentScope, getTimetableData } from '@/lib/student-data'
import { StudentOnlyNotice } from '@/components/shared/student-only-notice'
import { TimetableView } from './timetable-view'

export default async function TimetablePage() {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return (
      <StudentOnlyNotice reason={ctx.roles.includes('STUDENT') ? 'no-enrolment' : 'not-student'} />
    )
  }
  const data = await getTimetableData(ctx, scope)
  return <TimetableView data={data} />
}
