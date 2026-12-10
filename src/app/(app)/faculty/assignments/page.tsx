import { requireAuth } from '@/lib/auth-server'
import { getFacultyAssignments, getFacultyScope } from '@/lib/faculty-data'
import { parseEnumParam, parsePageParam } from '@/lib/student-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { FacultyAssignmentsListView } from './faculty-assignments-list-view'

export default async function FacultyAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[]
    status?: string | string[]
    page?: string | string[]
  }>
}) {
  const ctx = await requireAuth('/faculty/assignments')
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
  }
  const params = await searchParams
  const filter = {
    q: typeof params.q === 'string' ? params.q : undefined,
    status: parseEnumParam(params.status, ['DRAFT', 'PUBLISHED', 'CLOSED'] as const, undefined),
    page: parsePageParam(params.page),
  }
  const data = await getFacultyAssignments(scope, filter)
  return (
    <FacultyAssignmentsListView
      data={data}
      canCreate={scope.ownKeys.length > 0}
      termName={scope.term.name}
      filters={{ q: filter.q ?? '', status: filter.status ?? 'all' }}
    />
  )
}
