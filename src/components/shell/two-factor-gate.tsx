'use client'

import * as React from 'react'
import { usePathname, useRouter } from 'next/navigation'

// Client-side 2FA enforcement gate (Phase 1). Staff and admin roles must
// have TOTP enabled; if they do not, they are sent to Settings to set it
// up. The settings page itself is exempt (that is where setup happens).
// This is a UX gate, not the security boundary: every page, API route and
// Server Action still verifies the session against the database.
export function TwoFactorGate({ needsSetup }: { needsSetup: boolean }) {
  const router = useRouter()
  const pathname = usePathname()

  React.useEffect(() => {
    if (needsSetup && pathname !== '/settings') {
      router.replace('/settings?setup2fa=1')
    }
  }, [needsSetup, pathname, router])

  return null
}
