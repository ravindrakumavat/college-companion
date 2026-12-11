import { requireAuth } from '@/lib/auth-server'
import { getImportJobs } from '@/lib/actions/import'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { PageHeader } from '@/components/shared/page-header'
import ImportForm from './import-form'

// Import page (Phase 1, T4 — minimal admin surface). College admins
// upload a CSV (students, faculty, subjects, enrolments), preview it
// dry-run style, then commit the valid rows. Nothing is written on
// preview except the ImportJob record itself.
//
// The role check does NOT throw here: a throw from a page lands in
// the error boundary, and a student opening this page used to see a
// "Something went wrong" crash screen instead of a plain denial.
export default async function ImportPage() {
  const ctx = await requireAuth('/admin/import')
  if (!ctx.roles.includes('COLLEGE_ADMIN')) {
    return (
      <AdminOnlyNotice
        description="CSV import is an admin tool — it writes other people's records."
        body="You are signed in with a student account. Ask your college admin to run the import, or sign in with an admin account."
      />
    )
  }
  const jobs = await getImportJobs()
  return (
    <div className="space-y-6">
      <PageHeader
        title="Import from CSV"
        description="Bring a whole department in at once. Preview first — nothing is saved until you commit the valid rows."
        eyebrow="Admin"
      />
      <ImportForm jobs={jobs} />
    </div>
  )
}
