import { requireAuth } from '@/lib/auth-server'
import { getNotesData, getStudentScope, parsePageParam } from '@/lib/student-data'
import { StudentOnlyNotice } from '@/components/shared/student-only-notice'
import { NotesView } from './notes-view'

type SearchParams = Promise<{ q?: string; subject?: string; sort?: string; page?: string }>

const SORTS = ['recent', 'name', 'size'] as const
type SortKey = (typeof SORTS)[number]

export default async function NotesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return (
      <StudentOnlyNotice reason={ctx.roles.includes('STUDENT') ? 'no-enrolment' : 'not-student'} />
    )
  }
  const sp = await searchParams
  const sort: SortKey = SORTS.includes(sp.sort as SortKey) ? (sp.sort as SortKey) : 'recent'
  const subjectId = sp.subject && scope.subjectIds.includes(sp.subject) ? sp.subject : undefined
  const data = await getNotesData(ctx, scope, {
    q: sp.q?.trim() || undefined,
    subjectId,
    sort,
    page: parsePageParam(sp.page),
  })
  return (
    <NotesView
      data={data}
      subjects={scope.subjects}
      filters={{ q: sp.q ?? '', subjectId: subjectId ?? 'all', sort }}
    />
  )
}
