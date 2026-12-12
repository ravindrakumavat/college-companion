/**
 * Canonical public URL of the product, used for the sitemap, robots.txt,
 * metadataBase and anywhere else an absolute URL is required.
 *
 * Phase 3 (C4): the domain is not registered yet (varsiq.in later), so
 * the URL comes from the environment — `NEXT_PUBLIC_APP_URL` first (it is
 * inlined into client bundles, so marketing components see the same
 * value), then the server-only `APP_URL` — falling back to the current
 * Vercel deployment. Attaching the real domain is then a config change
 * (set the env vars), not a code change. No domain is hardcoded anywhere
 * else in the app.
 */
const FALLBACK_SITE_URL = 'https://college-companion-nine.vercel.app'

function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL
  if (!raw) return FALLBACK_SITE_URL
  try {
    // Normalise: must be an absolute http(s) URL; store without a
    // trailing slash so `${SITE_URL}/path` never doubles it.
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return FALLBACK_SITE_URL
    return url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, ''))
  } catch {
    return FALLBACK_SITE_URL
  }
}

export const SITE_URL = resolveSiteUrl()

/** Host shown in marketing chrome (e.g. the dashboard preview URL bar). */
export const SITE_HOST = new URL(SITE_URL).host

/** Grievance/support contact shown on the legal pages (Phase 4, D3).
 * Env-driven so the real address plugs in with the domain; the
 * placeholder is obviously a placeholder, never a fake real inbox. */
export function supportEmail(): string {
  return process.env.SUPPORT_EMAIL?.trim() || 'support@example.com'
}
