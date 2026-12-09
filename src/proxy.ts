import { NextResponse, type NextRequest } from 'next/server'
import { getSessionCookie } from 'better-auth/cookies'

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
  '/profile',
  '/settings',
  '/admin',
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

  if (isAuthPage && sessionCookie) {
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
