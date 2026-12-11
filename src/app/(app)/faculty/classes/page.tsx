import { requireAuth } from '@/lib/auth-server'
import { getFacultyClasses, getFacultyScope } from '@/lib/faculty-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { FacultyClassesListView } from './faculty-classes-list-view'

export default async function FacultyClassesPage() {
  const ctx = await requireAuth('/faculty/classes')
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
  }
  const classes = await getFacultyClasses(scope)
  return <FacultyClassesListView classes={classes} termName={scope.term.name} isHod={scope.isHod} />
}
