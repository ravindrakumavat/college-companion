import { requireAuth } from '@/lib/auth-server'
import { getAdminTimetableData, getAdminTimetableScope } from '@/lib/admin-timetable'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { TimetableBuilderView } from './timetable-builder-view'

// Timetable builder (Phase 2, A3). College admins build the weekly
// timetable with a form; HoD views their department's timetable
// read-only. The role check does NOT throw here: a throw from a page
// lands in the error boundary, and a student opening this page used
// to see a "Something went wrong" crash screen instead of a plain
// denial (the same defect T5 fixed on /admin/invite).
export default async function AdminTimetablePage() {
  const ctx = await requireAuth('/admin/timetable')
  if (!ctx.roles.includes('COLLEGE_ADMIN') && !ctx.roles.includes('HOD')) {
    return (
      <AdminOnlyNotice
        description="The timetable builder is an admin tool — it sets the whole college's weekly schedule."
        body="You are signed in without an admin account. Ask your college admin to change the timetable, or sign in with an admin account."
      />
    )
  }
  const scope = await getAdminTimetableScope(ctx)
  if (!scope) {
    return (
      <AdminOnlyNotice
        description="The timetable builder is not available for your account."
        body="Ask your college admin to check your account, or sign in with an admin account."
      />
    )
  }
  if ('reason' in scope) {
    return scope.reason === 'no-active-term' ? (
      <AdminOnlyNotice
        description="No active term yet."
        body="Ask your college admin to set up a term first, or sign in with an admin account."
      />
    ) : (
      <AdminOnlyNotice
        description="No department assigned."
        body="Ask your college admin to assign you a department, or sign in with an admin account."
      />
    )
  }
  const data = await getAdminTimetableData(scope)
  return <TimetableBuilderView data={data} />
}
