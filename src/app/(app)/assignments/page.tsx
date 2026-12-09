import { requireAuth } from '@/lib/auth-server'
import {
  getAssignmentCounts,
  getAssignmentsData,
  getStudentScope,
  parsePageParam,
  type AssignmentStatusView,
} from '@/lib/student-data'
import { StudentOnlyNotice } from '@/components/shared/student-only-notice'
import { AssignmentsView } from './assignments-view'

type SearchParams = Promise<{ q?: string; status?: string; subject?: string; page?: string }>

const STATUSES: AssignmentStatusView[] = ['pending', 'submitted', 'graded', 'overdue']

export default async function AssignmentsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return (
      <StudentOnlyNotice reason={ctx.roles.includes('STUDENT') ? 'no-enrolment' : 'not-student'} />
    )
  }
  const sp = await searchParams
  const status = STATUSES.includes(sp.status as AssignmentStatusView)
    ? (sp.status as AssignmentStatusView)
    : undefined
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
