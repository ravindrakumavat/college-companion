import { requireAuth } from '@/lib/auth-server'
import { getFacultyClassDetail, getFacultyScope } from '@/lib/faculty-data'
import { parsePageParam } from '@/lib/student-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { FacultyClassDetailView } from './faculty-class-detail-view'

export default async function FacultyClassDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ subjectId: string; sectionId: string }>
  searchParams: Promise<{ page?: string | string[] }>
}) {
  const { subjectId, sectionId } = await params
  const ctx = await requireAuth(`/faculty/classes/${subjectId}/${sectionId}`)
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
  }
  const query = await searchParams
  const data = await getFacultyClassDetail(scope, subjectId, sectionId, parsePageParam(query.page))
  if (!data) {
    return (
      <FacultyOnlyNotice
        reason="no-scope"
        description="Class view is scoped to your assigned classes."
      />
    )
  }
  return <FacultyClassDetailView data={data} />
}
