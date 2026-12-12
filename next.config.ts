import type { NextConfig } from 'next'
import path from 'node:path'

// Security headers (Phase 4, D2). These apply to every route,
// including API routes and static assets. Content-Security-Policy
// is NOT here: it carries a per-request nonce and is set in
// src/proxy.ts (see docs/security.md). Setting CSP in both places
// would make browsers enforce the intersection of the two.
//
// HSTS: one year, subdomains included. No `preload` until the real
// domain (varsiq.in) is attached and HTTPS-only everywhere is
// confirmed — preload is effectively irreversible.
const securityHeaders = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains',
  },
  // Belt-and-braces with CSP frame-ancestors 'none' (proxy) for
  // older browsers.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The app uses none of these; push notifications are not a
  // Permissions-Policy feature. Deny by default.
  {
    key: 'Permissions-Policy',
    value:
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), midi=(), display-capture=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
]

const nextConfig: NextConfig = {
  turbopack: {
    root: path.join(__dirname),
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }]
  },
}

export default nextConfig
