import { requireRole } from '@/lib/auth-server'
import { getImportJobs } from '@/lib/actions/import'
import { PageHeader } from '@/components/shared/page-header'
import ImportForm from './import-form'

// Import page (Phase 1, T4 — minimal admin surface). College admins
// upload a CSV (students, faculty, subjects, enrolments), preview it
// dry-run style, then commit the valid rows. Nothing is written on
// preview except the ImportJob record itself.
export default async function ImportPage() {
  await requireRole(['COLLEGE_ADMIN'], '/admin/import')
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
