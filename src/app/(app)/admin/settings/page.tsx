import { requireAuth } from '@/lib/auth-server'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { PageHeader } from '@/components/shared/page-header'
import {
  COMPLAINT_CATEGORY_OPTIONS,
  NOTIFICATION_EVENT_OPTIONS,
  getAdminSettingsData,
} from '@/lib/admin-settings'
import SettingsForm from './settings-form'

// College settings panel (Phase 2, A5). The configurability list
// made live: college identity/branding, academic policy, complaint
// categories + SLAs, notification defaults, and a link out to term
// structure (A1). Term dates are edited in /admin/structure, not
// here — this page only shows the active term and links to it.
//
// The role check does NOT throw here: a throw from a page lands in
// the error boundary, and a non-admin opening this page used to see
// a "Something went wrong" crash screen instead of a plain denial.
// HoDs get the same page read-only (no save button, inputs
// disabled); students and super-admins get the notice.
export default async function AdminSettingsPage() {
  const ctx = await requireAuth('/admin/settings')
  const data = await getAdminSettingsData(ctx)
  if (!data) {
    return (
      <AdminOnlyNotice
        description="College settings are an admin tool — they change policy for the whole college."
        body="You are signed in without a college admin account. Ask your college admin to change a setting, or sign in with an admin account."
      />
    )
  }
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="College settings"
        description="Policy for the whole college, in one place. Every save is written to the audit log with only the keys that changed."
      />
      <SettingsForm
        data={data}
        categoryOptions={COMPLAINT_CATEGORY_OPTIONS}
        eventOptions={NOTIFICATION_EVENT_OPTIONS}
      />
    </div>
  )
}
