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
