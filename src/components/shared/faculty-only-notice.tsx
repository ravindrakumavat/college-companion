import { GlassCard } from './glass-card'
import { PageHeader } from './page-header'

// Shown on faculty pages when the signed-in user cannot use them:
// either they hold neither FACULTY nor HOD, the college has no active
// term, the class/session they asked for is outside their scope, or
// their account is not linked to a college (the complaint queue,
// which needs no term — A4 fix round). Never an empty page, never a
// crash — the role check does not throw from a page (a throw lands in
// the error boundary).

export type FacultyNoticeReason = 'not-faculty' | 'no-term' | 'no-scope' | 'no-college'

const COPY: Record<FacultyNoticeReason, { title: string; body: string }> = {
  'not-faculty': {
    title: 'This page is for faculty',
    body: 'You are signed in with a student or admin account. Faculty tools are for faculty members and heads of department — ask your college admin if you should have access.',
  },
  'no-term': {
    title: 'No active term yet',
    body: 'There is no active term for your college, so there are no classes to mark. Ask your college admin to activate a term.',
  },
  'no-scope': {
    title: 'Not your class',
    body: 'That class or session is not assigned to you. You can only mark classes in your own assignment list — heads of department can view their department\u2019s sessions, but not mark for another faculty member.',
  },
  'no-college': {
    title: 'No college linked',
    body: 'Your account is not linked to a college, so there are no complaints to show. Ask your college admin to check your account.',
  },
}

export function FacultyOnlyNotice({
  reason,
  description,
}: {
  reason: FacultyNoticeReason
  /** Page-specific scope line; defaults to the attendance wording. */
  description?: string
}) {
  const copy = COPY[reason]
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty"
        title={copy.title}
        description={description ?? 'Attendance marking is scoped to your assigned classes.'}
      />
      <GlassCard className="p-6">
        <p className="text-sm leading-relaxed">{copy.body}</p>
      </GlassCard>
    </div>
  )
}
