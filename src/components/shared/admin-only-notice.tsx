import { GlassCard } from './glass-card'
import { PageHeader } from './page-header'

// Shown on admin pages when the signed-in user is not a college
// admin. Never an empty page, never a crash — the role check
// throws, and a throw from a page lands in the error boundary, which
// is why a student used to see "Something went wrong" here.
//
// The defaults are generic, so any admin page may render this bare.
// Pages with a specific tool pass their own copy instead (import
// keeps its CSV wording; the users page passes its own too, and the
// timetable page passes its own too; reports passes its own title
// because HoD may see that page). The old default assumed the
// import page, which was wrong on the invite page that also rendered
// it bare.
export function AdminOnlyNotice({
  title = 'This page is for college admins',
  description = "This page is an admin tool — it changes other people's records.",
  body = 'You are signed in without an admin account. Ask your college admin, or sign in with an admin account.',
}: {
  title?: string
  description?: string
  body?: string
}) {
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Admin" title={title} description={description} />
      <GlassCard className="p-6">
        <p className="text-sm leading-relaxed">{body}</p>
      </GlassCard>
    </div>
  )
}
