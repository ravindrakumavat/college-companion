import { requireAuth } from '@/lib/auth-server'
import { getProfileData, getStudentScope } from '@/lib/student-data'
import { StudentOnlyNotice } from '@/components/shared/student-only-notice'
import { ProfileView } from './profile-view'

export default async function ProfilePage() {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return (
      <StudentOnlyNotice reason={ctx.roles.includes('STUDENT') ? 'no-enrolment' : 'not-student'} />
    )
  }
  const data = await getProfileData(ctx, scope)
  return <ProfileView data={data} threshold={scope.attendanceThreshold} />
}
