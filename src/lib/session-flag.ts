// Shared query-param flag marking "no database session where one was
// expected". Written by the server-side guard (requireAuth in
// auth-server.ts), read by the proxy (src/proxy.ts) and the login page
// (src/app/(auth)/login/page.tsx) — one source of truth so a rename or
// typo in one place cannot silently reintroduce the /login ↔ /dashboard
// redirect loop for browsers holding a dead session cookie (sessions
// revoked elsewhere: password change, sign-out everywhere on another
// device). The flag carries no trust: /login still requires credentials.
// Plain constants only, so both server code and client components can
// import this module.
export const SESSION_EXPIRED_PARAM = 'session'
export const SESSION_EXPIRED_VALUE = 'expired'

// A suspended college's users are rejected in loadSession (S1) and sent
// to /login with this flag instead of the generic expired one, so the
// login page can say plainly that the college's access is suspended.
// Same no-trust rule as above: the flag only picks the message.
export const SUSPENDED_PARAM = 'suspended'
export const SUSPENDED_VALUE = '1'
