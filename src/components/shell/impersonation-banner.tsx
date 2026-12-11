import { ShieldAlert } from 'lucide-react'

import type { ImpersonationContext } from '@/lib/auth-server'
import { EndImpersonationButton } from './end-impersonation-button'

const ROLE_LABELS: Record<string, string> = {
  STUDENT: 'Student',
  FACULTY: 'Faculty',
  HOD: 'Head of Department',
  COLLEGE_ADMIN: 'College Admin',
  SUPER_ADMIN: 'Platform Admin',
}

// The impersonation banner (S1). Rendered server-side from the
// impersonation session — never a client flag — so it cannot be
// hidden by toggling client state. It is deliberately unmissable:
// full-width, high-contrast, above everything else in the shell. It
// shows while the browser holds the impersonation session, i.e. to
// the super-admin operating it (the target user, on their own device,
// never sees it — their own sessions are not impersonation sessions).
export function ImpersonationBanner({
  impersonation,
  targetName,
  targetRoles,
}: {
  impersonation: ImpersonationContext
  targetName: string
  targetRoles: string[]
}) {
  const endsAt = impersonation.expiresAt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  })
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-amber-500/40 bg-amber-500 px-4 py-2.5 text-amber-950 sm:px-6"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span className="truncate">
          Impersonating {targetName} (
          {targetRoles.map((r) => ROLE_LABELS[r] ?? r).join(', ') || 'user'}) for support — started
          by {impersonation.superAdminName}, ends {endsAt}. Reason: {impersonation.reason}
        </span>
      </span>
      <EndImpersonationButton />
    </div>
  )
}
