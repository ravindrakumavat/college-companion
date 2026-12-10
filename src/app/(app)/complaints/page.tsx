import { requireAuth } from '@/lib/auth-server'
import { getComplaintsData, getStudentScope } from '@/lib/student-data'
import { StudentOnlyNotice, studentNoticeReason } from '@/components/shared/student-only-notice'
import { ComplaintsView } from './complaints-view'

export default async function ComplaintsPage() {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return <StudentOnlyNotice reason={studentNoticeReason(ctx)} />
  }
  const data = await getComplaintsData(ctx, scope)
  return <ComplaintsView data={data} />
}
