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

// Content-Security-Policy (Phase 4, D2), nonce-based per the Next 16
// CSP guide (node_modules/next/dist/docs/01-app/02-guides/
// content-security-policy.md): proxy mints a fresh nonce per request,
// Next applies it to framework/page scripts during SSR. That requires
// dynamic rendering — the root layout opts in with `connection()` —
// which this app mostly is anyway (every authed page reads the
// session); the landing/login pages lose static caching, accepted
// for a strict script policy (docs/security.md).
//
// style-src keeps 'unsafe-inline': React style attributes and
// framer-motion set inline styles, and a nonce cannot cover style
// ATTRIBUTES. Script execution — the XSS vector that matters —
// stays nonce + strict-dynamic only.
// img-src allows the Vercel Blob host family for signed file URLs;
// the college logo itself is served same-origin (/api/college/logo).
function contentSecurityPolicy(nonce: string): string {
  const isDev = process.env.NODE_ENV === 'development'
  return [
    "default-src 'self'",
    // checkout.razorpay.com: Razorpay checkout.js (E1). strict-dynamic
    // already trusts scripts loaded by nonced scripts; the host entry
    // covers the direct script tag the billing page injects.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://checkout.razorpay.com${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https://*.blob.vercel-storage.com",
    "font-src 'self' data:",
    "connect-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
    'frame-src https://api.razorpay.com https://checkout.razorpay.com',
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ')
}

export function proxy(request: NextRequest) {
  const sessionCookie = getSessionCookie(request)
  const { pathname } = request.nextUrl
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const csp = contentSecurityPolicy(nonce)

  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const isAuthPage = AUTH_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`))

  if (isProtected && !sessionCookie) {
    const url = new URL('/login', request.url)
    url.searchParams.set('next', pathname)
    const redirect = NextResponse.redirect(url)
    redirect.headers.set('Content-Security-Policy', csp)
    return redirect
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
    const redirect = NextResponse.redirect(new URL('/dashboard', request.url))
    redirect.headers.set('Content-Security-Policy', csp)
    return redirect
  }

  // Pass the pathname to server components: the (app) layout enforces
  // 2FA server-side and needs to know whether this is /settings (the
  // setup page is exempt from the redirect).
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-pathname', pathname)
  // Next reads the nonce from the request CSP header during SSR and
  // stamps it on its scripts; x-nonce is for any future <Script>.
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', csp)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('Content-Security-Policy', csp)
  return response
}

export const config = {
  // Everything except API routes, static files, image optimisation and
  // metadata files. Server Actions are POSTs to the page route, so they
  // stay covered by the same matcher.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|icon.svg).*)'],
}
