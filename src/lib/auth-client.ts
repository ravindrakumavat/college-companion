import { createAuthClient } from 'better-auth/react'
import { twoFactorClient } from 'better-auth/plugins/two-factor'

// Browser-side auth client (Phase 1). Talks to the better-auth route
// handler at /api/auth. No secrets here — the session lives in an
// httpOnly cookie set by the server.
export const authClient = createAuthClient({
  plugins: [twoFactorClient()],
})
