import { requireAuth } from '@/lib/auth-server'
import { getProfileData, getStudentScope } from '@/lib/student-data'
import { StudentOnlyNotice, studentNoticeReason } from '@/components/shared/student-only-notice'
import { ProfileView } from './profile-view'

export default async function ProfilePage() {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return <StudentOnlyNotice reason={studentNoticeReason(ctx)} />
  }
  const data = await getProfileData(ctx, scope)
  return <ProfileView data={data} threshold={scope.attendanceThreshold} />
}
