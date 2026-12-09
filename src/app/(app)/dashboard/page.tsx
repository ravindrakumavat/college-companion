import { requireAuth } from '@/lib/auth-server'
import { getDashboardData, getStudentScope } from '@/lib/student-data'
import { StudentOnlyNotice } from '@/components/shared/student-only-notice'
import { DashboardView } from './dashboard-view'

export default async function DashboardPage() {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return (
      <StudentOnlyNotice reason={ctx.roles.includes('STUDENT') ? 'no-enrolment' : 'not-student'} />
    )
  }
  const data = await getDashboardData(ctx, scope)
  return <DashboardView data={data} />
}
