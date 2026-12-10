import type { Role } from '@prisma/client'

import { GlassCard } from './glass-card'
import { PageHeader } from './page-header'

// Shown on student pages when the signed-in user cannot use them:
// either they are not a student (faculty/admin tools arrive in
// Phase 2), or they are a student with no enrolment in the active
// term. Never an empty page, never a crash.
export function studentNoticeReason(ctx: { roles: Role[] }): 'not-student' | 'no-enrolment' {
  return ctx.roles.includes('STUDENT') ? 'no-enrolment' : 'not-student'
}
export function StudentOnlyNotice({ reason }: { reason: 'not-student' | 'no-enrolment' }) {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Student page"
        title="This page is for students"
        description="Everything here is scoped to a student's own enrolment."
      />
      <GlassCard className="p-6">
        <p className="text-sm leading-relaxed">
          {reason === 'not-student'
            ? "You are signed in with a staff or admin account. This page is for students — it is scoped to a student's own enrolment, so it is not available to you."
            : 'No enrolment was found for you in the active term. Ask your college admin to enrol you, then refresh this page.'}
        </p>
      </GlassCard>
    </div>
  )
}
