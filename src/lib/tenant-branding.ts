import 'server-only'

import { headers } from 'next/headers'

import {
  DEFAULT_BRANDING,
  productNameOf,
  tenantSlugFromHost,
  type CollegeBranding,
} from './branding'
import { parseCollegeSettings } from './college-settings'
import { prisma } from './prisma'
import { supportEmail } from './site'

// Tenant branding resolution (Phase 5, E3). Two entry points:
// - by collegeId, for signed-in shell/email rendering;
// - by Host header, for pre-login pages (login, legal) once
//   TENANT_ROOT_DOMAIN is set and colleges get subdomains.
// With the env unset the host path always returns null and every
// page renders exactly as before E3.

export type TenantBranding = {
  collegeId: string
  collegeName: string
  slug: string
  primaryColor: string | null
  hasLogo: boolean
  branding: CollegeBranding
  productName: string
  /** Tenant support inbox, else the platform SUPPORT_EMAIL. */
  supportEmail: string
}

function toTenantBranding(college: {
  id: string
  name: string
  slug: string
  primaryColor: string | null
  logoUrl: string | null
  settings: unknown
}): TenantBranding {
  const branding = parseCollegeSettings(college.settings).branding
  return {
    collegeId: college.id,
    collegeName: college.name,
    slug: college.slug,
    primaryColor: college.primaryColor,
    hasLogo: Boolean(college.logoUrl),
    branding,
    productName: productNameOf(branding),
    supportEmail: branding.supportEmail ?? supportEmail(),
  }
}

const COLLEGE_BRANDING_SELECT = {
  id: true,
  name: true,
  slug: true,
  primaryColor: true,
  logoUrl: true,
  settings: true,
} as const

export async function getCollegeBranding(collegeId: string): Promise<TenantBranding | null> {
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: COLLEGE_BRANDING_SELECT,
  })
  return college ? toTenantBranding(college) : null
}

/** Branding for the college named by the request Host
 * (slug.<TENANT_ROOT_DOMAIN>), or null. Fail-soft: pre-login pages
 * must render even if the DB hiccups. The logo itself is not served
 * pre-login (the logo route requires a session — private store);
 * name, product name and accent colour carry the branding. */
export async function getTenantBrandingFromHost(): Promise<TenantBranding | null> {
  const slug = tenantSlugFromHost((await headers()).get('host'), process.env.TENANT_ROOT_DOMAIN)
  if (!slug) return null
  try {
    const college = await prisma.college.findFirst({
      where: { OR: [{ slug }, { subdomain: slug }] },
      select: COLLEGE_BRANDING_SELECT,
    })
    return college ? toTenantBranding(college) : null
  } catch (error) {
    console.error('Tenant branding lookup failed:', error)
    return null
  }
}

export { DEFAULT_BRANDING }
