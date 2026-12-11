import { redirect } from 'next/navigation'

import { requireAuth } from '@/lib/auth-server'
import { getDashboardData, getStudentScope } from '@/lib/student-data'
import { StudentOnlyNotice, studentNoticeReason } from '@/components/shared/student-only-notice'
import { DashboardView } from './dashboard-view'

export default async function DashboardPage() {
  const ctx = await requireAuth()
  // A platform super-admin lands here after sign-in (the login
  // callback default) — the dashboard is a student page, so send them
  // to their console instead of a student notice (S1).
  if (ctx.roles.includes('SUPER_ADMIN') && !ctx.collegeId && !ctx.impersonation) {
    redirect('/platform')
  }
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return <StudentOnlyNotice reason={studentNoticeReason(ctx)} />
  }
  const data = await getDashboardData(ctx, scope)
  return <DashboardView data={data} />
}
