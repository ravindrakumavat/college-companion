import { NextResponse, type NextRequest } from 'next/server'
import { getSessionCookie } from 'better-auth/cookies'

import {
  SESSION_EXPIRED_PARAM,
  SESSION_EXPIRED_VALUE,
  SUSPENDED_PARAM,
  SUSPENDED_VALUE,
} from './lib/session-flag'

// Route protection (Phase 1, Next.js 16 `proxy` convention — `middleware`
// is deprecated and renamed to `proxy`; see
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md).
//
// This is an OPTIMISTIC check only: it looks for the session cookie and
// redirects. It must never be the only defence — every page, API route
// and Server Action re-verifies the session against the database through
// src/lib/auth-server.ts (requireAuth), and every data query is scoped
// by college_id and enrolment. Proxy cannot read the database.

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/attendance',
  '/assignments',
  '/timetable',
  '/notes',
  '/complaints',
  '/notifications',
  '/companion',
  '/profile',
  '/settings',
  '/admin',
  '/faculty',
  '/platform',
]

const AUTH_PAGES = ['/login', '/register', '/forgot-password', '/reset-password']
// NOTE: /activate is deliberately NOT listed here — the user arrives there
// signed in (the verification link creates a session) and must be able to
// reach it to set their first password.

export function proxy(request: NextRequest) {
  const sessionCookie = getSessionCookie(request)
  const { pathname } = request.nextUrl

  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const isAuthPage = AUTH_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`))

  if (isProtected && !sessionCookie) {
    const url = new URL('/login', request.url)
    url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }

  // A browser whose sessions were revoked elsewhere (password change with
  // revokeOtherSessions, sign-out everywhere on another device) still
  // holds a dead session cookie: the proxy cannot tell it from a live one
  // (it never reads the database — by design). Without the exemption
  // below, such a browser loops forever: /login bounces it to /dashboard
  // on cookie presence, the app layout rejects the dead session and sends
  // it back to /login, on a blank page. The server-side guard marks that
  // redirect with ?session=expired, so let a browser carrying the flag
  // reach the sign-in form. The flag grants nothing: /login still requires
  // credentials, and a signed-in user who lands on /login with it simply
  // sees the form. The same exemption covers ?suspended=1 (S1): a
  // suspended college's users also hold a dead-but-present cookie.
  const sessionExpired =
    request.nextUrl.searchParams.get(SESSION_EXPIRED_PARAM) === SESSION_EXPIRED_VALUE ||
    request.nextUrl.searchParams.get(SUSPENDED_PARAM) === SUSPENDED_VALUE
  if (isAuthPage && sessionCookie && !sessionExpired) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  // Pass the pathname to server components: the (app) layout enforces
  // 2FA server-side and needs to know whether this is /settings (the
  // setup page is exempt from the redirect).
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-pathname', pathname)
  return NextResponse.next({ request: { headers: requestHeaders } })
}

export const config = {
  // Everything except API routes, static files, image optimisation and
  // metadata files. Server Actions are POSTs to the page route, so they
  // stay covered by the same matcher.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|icon.svg).*)'],
}
