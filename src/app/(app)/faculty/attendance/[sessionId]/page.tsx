import { requireAuth } from '@/lib/auth-server'
import { getFacultyScope, getFacultySessionData } from '@/lib/faculty-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { SessionDetailView } from './session-detail-view'

export default async function FacultySessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>
}) {
  const { sessionId } = await params
  const ctx = await requireAuth(`/faculty/attendance/${sessionId}`)
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
  }
  const data = await getFacultySessionData(ctx, scope, sessionId)
  if (!data) {
    return <FacultyOnlyNotice reason="no-scope" />
  }
  return <SessionDetailView data={data} />
}
