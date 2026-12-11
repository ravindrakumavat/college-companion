'use client'

import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { endImpersonationFromBanner } from '@/lib/actions/platform'

// Ends the impersonation behind this browser and takes the
// super-admin back to the platform console. A hard navigation (not a
// router push): the session cookie changed, so client-side state is
// stale and must be rebuilt from the restored session.
//
// Not runAction: the action can return { ok: false, redirectTo } when
// the session already ended (expired in another tab) — the browser
// must still navigate to /login, not sit on a dead session with an
// error toast.
export function EndImpersonationButton() {
  const [busy, setBusy] = useState(false)
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        void endImpersonationFromBanner()
          .then((result) => {
            if (!result.ok) toast.error(result.message)
            window.location.href = result.redirectTo ?? '/platform'
          })
          .catch(() => {
            toast.error('Something went wrong — try again.')
            setBusy(false)
          })
      }}
    >
      End session
    </Button>
  )
}
