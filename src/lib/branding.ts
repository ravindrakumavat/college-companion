// White-labelling primitives (Phase 5, E3). Pure module (no
// server-only, no DB) so shell rendering, email sending, host
// parsing and tests all share one spelling.
//
// Branding storage: College.name / logoUrl / primaryColor columns
// (Phase 2, A5) plus a `branding` object in College.settings JSON
// (product name, support email, hide-powered-by, email-from +
// verified flag) — settings JSON avoids a migration and merges
// key-by-key like every other per-college config.

import { featureAllowed, type PlanId, type SubscriptionStatusId } from './plans'

export const DEFAULT_PRODUCT_NAME = 'College Companion'

export type CollegeBranding = {
  /** Display name for the product at this college; null = default. */
  productName: string | null
  /** College support inbox shown in shell/legal footers; null = the
   * platform SUPPORT_EMAIL. */
  supportEmail: string | null
  /** Pro colleges may hide the "Powered by" footer (plan-gated). */
  hidePoweredBy: boolean
  /** Sender identity the college wants, e.g.
   * "VESIT <noreply@vesit.edu.in>" or a bare address. Used ONLY when
   * emailDomainVerified is true. */
  emailFrom: string | null
  /** Set by the platform super-admin after the college's domain is
   * verified in Resend (SPF/DKIM). A college admin can never set
   * this themselves — changing emailFrom resets it. */
  emailDomainVerified: boolean
}

export const DEFAULT_BRANDING: CollegeBranding = {
  productName: null,
  supportEmail: null,
  hidePoweredBy: false,
  emailFrom: null,
  emailDomainVerified: false,
}

export function productNameOf(branding: CollegeBranding): string {
  return branding.productName?.trim() || DEFAULT_PRODUCT_NAME
}

/** "Powered by College Companion" visibility. Hiding it is the Pro
 * 'white-label' feature; trial tenants evaluate everything (same
 * semantics as every other gate) and legacy tenants with no
 * subscription row keep full access. A lapsed college sees the
 * footer again — read-only keeps reads, not white-labelling. */
export function poweredByVisible(
  sub: { plan: PlanId; status: SubscriptionStatusId } | null,
  branding: CollegeBranding,
): boolean {
  if (!branding.hidePoweredBy) return true
  return !featureAllowed(sub, 'white-label')
}

// ---------------------------------------------------------------------------
// Accent colour: hex validation + contrast-safe foreground.
// College.primaryColor is stored as #RRGGBB (validated at save).
// Anything malformed reads as "no colour" so a bad row can never
// break the shell or inject arbitrary CSS.
// ---------------------------------------------------------------------------

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

export function isValidHexColor(value: string | null | undefined): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value.trim())
}

function rgbOf(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(hex: string): number {
  const channel = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = rgbOf(hex)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrastRatio(hexA: string, hexB: string): number {
  const [hi, lo] = [relativeLuminance(hexA), relativeLuminance(hexB)].sort((a, b) => b - a)
  return (hi + 0.05) / (lo + 0.05)
}

/** Text colour to put ON the accent: whichever of white / near-black
 * contrasts better, so a pale yellow brand colour never gets white
 * button text. */
export function contrastForeground(hex: string): string {
  return contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#111827') ? '#ffffff' : '#111827'
}

/** CSS variables for the app shell wrapper, or undefined when the
 * college has no (valid) colour — the theme default then applies
 * untouched. Sets primary + its foreground, the sidebar twins and
 * focus rings; deliberately does NOT retheme backgrounds/surfaces. */
export function accentCssVars(
  primaryColor: string | null | undefined,
): Record<string, string> | undefined {
  if (!isValidHexColor(primaryColor)) return undefined
  const color = primaryColor.trim().toLowerCase()
  const foreground = contrastForeground(color)
  return {
    '--primary': color,
    '--primary-foreground': foreground,
    '--sidebar-primary': color,
    '--sidebar-primary-foreground': foreground,
    '--ring': color,
    '--sidebar-ring': color,
  }
}

// ---------------------------------------------------------------------------
// Subdomain tenant resolution (config-ready, inactive until the real
// domain exists). TENANT_ROOT_DOMAIN=varsiq.in makes
// vesit.varsiq.in resolve to the college with slug/subdomain
// "vesit". Unset root = always null = today's behaviour exactly.
// ---------------------------------------------------------------------------

const RESERVED_SLUGS = new Set([
  'www',
  'app',
  'api',
  'admin',
  'platform',
  'mail',
  'smtp',
  'support',
  'help',
  'status',
  'blog',
  'docs',
  'dev',
  'staging',
  'test',
])

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

function normaliseHost(host: string | null | undefined): string | null {
  if (!host) return null
  // Strip port, lowercase, drop a trailing root dot. Reject anything
  // with spaces/slashes — a Host header is attacker-controlled.
  const cleaned = host.trim().toLowerCase().replace(/\.$/, '').split(':')[0]
  if (!cleaned || !/^[a-z0-9.-]+$/.test(cleaned)) return null
  return cleaned
}

/** Tenant slug from a Host header, or null for the root domain,
 * reserved labels, deeper nesting, foreign hosts, or when no root
 * domain is configured. */
export function tenantSlugFromHost(
  host: string | null | undefined,
  rootDomain: string | null | undefined,
): string | null {
  const root = normaliseHost(rootDomain)
  const hostname = normaliseHost(host)
  if (!root || !hostname) return null
  if (hostname === root) return null
  const suffix = `.${root}`
  if (!hostname.endsWith(suffix)) return null
  const label = hostname.slice(0, -suffix.length)
  // Exactly one label: a.b.varsiq.in is not a tenant.
  if (!label || label.includes('.')) return null
  if (RESERVED_SLUGS.has(label)) return null
  if (!SLUG.test(label)) return null
  return label
}

// ---------------------------------------------------------------------------
// Per-tenant email sender. The tenant address is used only when the
// platform has verified the college's domain in Resend; otherwise
// the global EMAIL_FROM (or Resend's shared onboarding sender)
// applies, so an unverified tenant can never spoof a domain.
// ---------------------------------------------------------------------------

const BARE_EMAIL = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/
const NAMED_EMAIL = /^[^<>]{1,80}<([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>$/

export function isValidEmailFrom(value: string | null | undefined): value is string {
  if (!value) return false
  const trimmed = value.trim()
  return BARE_EMAIL.test(trimmed) || NAMED_EMAIL.test(trimmed)
}

export const FALLBACK_EMAIL_FROM = 'College Companion <onboarding@resend.dev>'

export function resolveEmailFrom(input: {
  branding: CollegeBranding
  /** Global EMAIL_FROM / RESEND_FROM_EMAIL env value, if set. */
  globalFrom?: string | null
}): string {
  const { branding } = input
  if (branding.emailDomainVerified && isValidEmailFrom(branding.emailFrom)) {
    const tenant = branding.emailFrom.trim()
    // Bare address gets the product name as display name.
    return BARE_EMAIL.test(tenant) ? `${productNameOf(branding)} <${tenant}>` : tenant
  }
  return input.globalFrom?.trim() || FALLBACK_EMAIL_FROM
}
