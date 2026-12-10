import { requireAuth } from '@/lib/auth-server'
import {
  getAssignmentCounts,
  getAssignmentsData,
  getStudentScope,
  parseEnumParam,
  parsePageParam,
  type AssignmentStatusView,
} from '@/lib/student-data'
import { StudentOnlyNotice, studentNoticeReason } from '@/components/shared/student-only-notice'
import { AssignmentsView } from './assignments-view'

type SearchParams = Promise<{ q?: string; status?: string; subject?: string; page?: string }>

const STATUSES: AssignmentStatusView[] = ['pending', 'submitted', 'graded', 'overdue']

export default async function AssignmentsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return <StudentOnlyNotice reason={studentNoticeReason(ctx)} />
  }
  const sp = await searchParams
  const status = parseEnumParam(sp.status, STATUSES, undefined)
  const subjectId = sp.subject && scope.subjectIds.includes(sp.subject) ? sp.subject : undefined
  const [data, counts] = await Promise.all([
    getAssignmentsData(ctx, scope, {
      q: sp.q?.trim() || undefined,
      status,
      subjectId,
      page: parsePageParam(sp.page),
    }),
    getAssignmentCounts(ctx, scope),
  ])
  return (
    <AssignmentsView
      data={data}
      counts={counts}
      subjects={scope.subjects}
      filters={{ q: sp.q ?? '', status: status ?? 'all', subjectId: subjectId ?? 'all' }}
    />
  )
}
