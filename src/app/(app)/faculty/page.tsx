import { requireAuth } from '@/lib/auth-server'
import { getFacultyDashboardData, getFacultyScope } from '@/lib/faculty-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { FacultyDashboardView } from './faculty-dashboard-view'

export default async function FacultyPage() {
  const ctx = await requireAuth('/faculty')
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
  }
  const data = await getFacultyDashboardData(ctx, scope)
  return <FacultyDashboardView data={data} isHod={scope.isHod} canMark={scope.ownKeys.length > 0} />
}
