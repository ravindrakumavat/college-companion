import { requireAuth } from '@/lib/auth-server'
import {
  getAnnouncementsForStudent,
  getNotificationsData,
  getStudentScope,
  parsePageParam,
} from '@/lib/student-data'
import { StudentOnlyNotice } from '@/components/shared/student-only-notice'
import { NotificationsView } from './notifications-view'

type SearchParams = Promise<{ type?: string; page?: string }>

const TYPES = [
  'ATTENDANCE',
  'ASSIGNMENT',
  'EXAM',
  'ANNOUNCEMENT',
  'COMPLAINT',
  'GRADE',
  'SYSTEM',
] as const
type NotificationTypeFilter = (typeof TYPES)[number]

export default async function NotificationsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return (
      <StudentOnlyNotice reason={ctx.roles.includes('STUDENT') ? 'no-enrolment' : 'not-student'} />
    )
  }
  const sp = await searchParams
  const type = TYPES.includes(sp.type as NotificationTypeFilter)
    ? (sp.type as NotificationTypeFilter)
    : undefined
  const [data, announcements] = await Promise.all([
    getNotificationsData(ctx, { type, page: parsePageParam(sp.page) }),
    getAnnouncementsForStudent(ctx, scope, 10),
  ])
  return (
    <NotificationsView
      data={data}
      announcements={announcements}
      filters={{ type: type ?? 'ALL' }}
    />
  )
}
