import { toNextJsHandler } from 'better-auth/next-js'

import { auth } from '@/lib/auth'

// Better Auth route handler (Phase 1). All auth endpoints live here:
// /api/auth/sign-in/email, /sign-out, /verify-email, /request-password-reset,
// /reset-password, /two-factor/*, and the rest. No custom auth endpoints.
export const { GET, POST } = toNextJsHandler(auth)
