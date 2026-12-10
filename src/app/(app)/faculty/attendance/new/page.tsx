import { redirect } from 'next/navigation'

import { requireAuth } from '@/lib/auth-server'
import { getFacultyScope, getNewSessionData } from '@/lib/faculty-data'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { MarkingSheetView } from './marking-sheet-view'
import { NewSessionPicker } from './new-session-picker'

type SearchParams = Promise<{
  slotId?: string
  subjectId?: string
  sectionId?: string
  date?: string
  startTime?: string
}>

export default async function NewAttendancePage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireAuth('/faculty/attendance/new')
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyScope(ctx)
  if (!scope) {
    return <FacultyOnlyNotice reason="no-term" />
  }
  const sp = await searchParams
  const data = await getNewSessionData(ctx, scope, sp)
  if (data.kind === 'not-assigned') {
    return <FacultyOnlyNotice reason="no-scope" />
  }
  if (data.kind === 'exists') {
    // The lecture already has a session — offer it instead of a
    // second sheet. (The action refuses a duplicate too.)
    redirect(`/faculty/attendance/${data.sessionId}`)
  }
  if (data.kind === 'pick') {
    return <NewSessionPicker classes={data.classes} />
  }
  return <MarkingSheetView data={data} />
}
