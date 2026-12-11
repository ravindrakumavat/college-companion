import * as React from 'react'

import { ssoProviders } from '@/lib/auth'
import { LoginForm } from './login-form'

// Server wrapper: which SSO providers are configured is decided from
// server env vars (Phase 3, C4) and passed down as booleans — the
// client never sees client ids/secrets, and with no SSO env vars the
// login page is exactly the email/password form it was before.
export default function LoginPage() {
  return (
    <React.Suspense>
      <LoginForm sso={ssoProviders} />
    </React.Suspense>
  )
}
