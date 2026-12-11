import { requireAuth } from '@/lib/auth-server'
import {
  getAnnouncementsForStudent,
  getNotificationsData,
  getStudentScope,
  parseEnumParam,
  parsePageParam,
} from '@/lib/student-data'
import { StudentOnlyNotice, studentNoticeReason } from '@/components/shared/student-only-notice'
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

export default async function NotificationsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  // Notifications are per-user, not student-only: faculty, HoDs and
  // college admins receive them too (complaint assignments, support
  // sessions) and the bell's "View all" lands here. Staff get their
  // own list without the student announcements sidebar. The
  // super-admin belongs to no college and keeps the polite notice.
  if (!scope && !ctx.collegeId) {
    return <StudentOnlyNotice reason={studentNoticeReason(ctx)} />
  }
  const sp = await searchParams
  const type = parseEnumParam(sp.type, TYPES, undefined)
  const [data, announcements] = await Promise.all([
    getNotificationsData(ctx, { type, page: parsePageParam(sp.page) }),
    scope ? getAnnouncementsForStudent(ctx, scope, 10) : Promise.resolve([]),
  ])
  return (
    <NotificationsView
      data={data}
      announcements={announcements}
      filters={{ type: type ?? 'ALL' }}
    />
  )
}
