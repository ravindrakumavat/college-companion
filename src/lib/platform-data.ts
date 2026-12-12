import 'server-only'

import { prisma } from './prisma'
import { paginate } from './student-data'
import { formatBytes } from './utils'
import { getCollegeAiUsage, type CollegeAiUsage } from './ai/companion'
import { parseCollegeSettings } from './college-settings'
import type { CollegeStatus, Plan, Role, SubscriptionStatus } from '@prisma/client'

// Platform data-access layer (Phase 2, S1). Reads only — every query
// here is cross-college by design (the platform console is the one
// place that sees all tenants), and every caller is a
// requireSuperAdmin-guarded page or action. Nothing here is reachable
// from a college-scoped page.

// ---------------------------------------------------------------------------
// Student limit (enforced at invite and import time — S1)
// ---------------------------------------------------------------------------

/** Refusal message when adding `additional` students would pass the
 * college's plan limit, else null. A null limit means unlimited (only
 * for internal/demo tenants). Students are counted by STUDENT role
 * rows — deactivated students still hold a seat, because their
 * records remain. */
export async function checkStudentLimit(
  collegeId: string,
  additional: number,
): Promise<string | null> {
  const subscription = await prisma.subscription.findUnique({
    where: { collegeId },
    select: { studentLimit: true },
  })
  if (!subscription || subscription.studentLimit === null) return null
  const current = await prisma.userRole.count({
    where: { collegeId, role: 'STUDENT' },
  })
  if (current + additional > subscription.studentLimit) {
    return 'Student limit reached for this plan.'
  }
  return null
}

// ---------------------------------------------------------------------------
// Tenants
// ---------------------------------------------------------------------------

export type TenantListItem = {
  id: string
  name: string
  slug: string
  domain: string | null
  status: CollegeStatus
  isDemo: boolean
  plan: Plan | null
  subscriptionStatus: SubscriptionStatus | null
  studentLimit: number | null
  storageLimitMb: number | null
  studentCount: number
  facultyCount: number
  storageUsedBytes: number
  storageUsed: string
  lastImportAt: string | null
  createdAt: string
}

export async function listTenants(): Promise<TenantListItem[]> {
  const [colleges, roleCounts, storage, lastImports] = await Promise.all([
    prisma.college.findMany({
      select: {
        id: true,
        name: true,
        slug: true,
        domain: true,
        status: true,
        isDemo: true,
        createdAt: true,
        subscriptions: {
          select: {
            plan: true,
            status: true,
            studentLimit: true,
            storageLimitMb: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.userRole.groupBy({
      by: ['collegeId', 'role'],
      _count: { _all: true },
      where: { collegeId: { not: null } },
    }),
    prisma.file.groupBy({
      by: ['collegeId'],
      _sum: { sizeBytes: true },
      where: { deletedAt: null },
    }),
    prisma.importJob.groupBy({
      by: ['collegeId'],
      _max: { createdAt: true },
    }),
  ])
  const roleByCollege = new Map<string, Partial<Record<Role, number>>>()
  for (const row of roleCounts) {
    if (!row.collegeId) continue
    const entry = roleByCollege.get(row.collegeId) ?? {}
    entry[row.role] = row._count._all
    roleByCollege.set(row.collegeId, entry)
  }
  const storageByCollege = new Map(storage.map((r) => [r.collegeId, r._sum.sizeBytes ?? 0]))
  const importByCollege = new Map(
    lastImports.map((r) => [r.collegeId, r._max.createdAt?.toISOString() ?? null]),
  )
  return colleges.map((c) => {
    const sub = c.subscriptions[0] ?? null
    const roles = roleByCollege.get(c.id) ?? {}
    const storageUsedBytes = storageByCollege.get(c.id) ?? 0
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      domain: c.domain,
      status: c.status,
      isDemo: c.isDemo,
      plan: sub?.plan ?? null,
      subscriptionStatus: sub?.status ?? null,
      studentLimit: sub?.studentLimit ?? null,
      storageLimitMb: sub?.storageLimitMb ?? null,
      studentCount: roles.STUDENT ?? 0,
      facultyCount: (roles.FACULTY ?? 0) + (roles.HOD ?? 0),
      storageUsedBytes,
      storageUsed: formatBytes(storageUsedBytes),
      lastImportAt: importByCollege.get(c.id) ?? null,
      createdAt: c.createdAt.toISOString(),
    }
  })
}

export type TenantHealth = {
  usersByRole: Partial<Record<Role, number>>
  storageUsedBytes: number
  storageUsed: string
  importsLast30Days: { status: string; count: number }[]
  lockoutsLast7Days: number
}

export async function getTenantHealth(collegeId: string): Promise<TenantHealth> {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const [roleCounts, storage, imports, lockouts] = await Promise.all([
    prisma.userRole.groupBy({
      by: ['role'],
      _count: { _all: true },
      where: { collegeId },
    }),
    prisma.file.aggregate({
      _sum: { sizeBytes: true },
      where: { collegeId, deletedAt: null },
    }),
    prisma.importJob.groupBy({
      by: ['status'],
      _count: { _all: true },
      where: { collegeId, createdAt: { gte: thirtyDaysAgo } },
    }),
    prisma.auditLog.count({
      where: {
        collegeId,
        action: { in: ['LOGIN_FAILED', 'ACCOUNT_LOCKED'] },
        createdAt: { gte: sevenDaysAgo },
      },
    }),
  ])
  const usersByRole: Partial<Record<Role, number>> = {}
  for (const row of roleCounts) usersByRole[row.role] = row._count._all
  const storageUsedBytes = storage._sum.sizeBytes ?? 0
  return {
    usersByRole,
    storageUsedBytes,
    storageUsed: formatBytes(storageUsedBytes),
    importsLast30Days: imports.map((i) => ({ status: i.status, count: i._count._all })),
    lockoutsLast7Days: lockouts,
  }
}

export type TenantDetail = {
  id: string
  name: string
  slug: string
  domain: string | null
  status: CollegeStatus
  isDemo: boolean
  attendanceThreshold: number
  gradingScale: string
  createdAt: string
  /** Reason from the latest COLLEGE_SUSPENDED audit entry (the
   * College row itself stores no reason); null when never suspended. */
  suspensionReason: string | null
  subscription: {
    id: string
    plan: Plan
    status: SubscriptionStatus
    studentLimit: number | null
    storageLimitMb: number | null
    aiEnabled: boolean
    aiDailyCap: number
    currentPeriodStart: string | null
    currentPeriodEnd: string | null
  } | null
  invoices: {
    id: string
    invoiceNumber: string
    amountPaise: number
    gstAmountPaise: number
    status: string
    issuedAt: string
    paidAt: string | null
  }[]
  health: TenantHealth
  /** AI companion usage (Phase 3, C1): measured from AiRequestLog;
   * cost is $0 by construction (free tier, capped in code). */
  aiUsage: CollegeAiUsage
  /** White-labelling summary (E3) for the email-domain toggle. */
  branding: {
    productName: string | null
    emailFrom: string | null
    emailDomainVerified: boolean
  }
}

export async function getTenant(collegeId: string): Promise<TenantDetail | null> {
  const [college, health, suspension, aiUsage] = await Promise.all([
    prisma.college.findUnique({
      where: { id: collegeId },
      select: {
        id: true,
        name: true,
        slug: true,
        domain: true,
        status: true,
        isDemo: true,
        attendanceThreshold: true,
        gradingScale: true,
        createdAt: true,
        settings: true,
        subscriptions: {
          select: {
            id: true,
            plan: true,
            status: true,
            studentLimit: true,
            storageLimitMb: true,
            aiEnabled: true,
            aiDailyCap: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
          },
        },
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            amountPaise: true,
            gstAmountPaise: true,
            status: true,
            issuedAt: true,
            paidAt: true,
          },
          orderBy: { issuedAt: 'desc' },
          take: 20,
        },
      },
    }),
    getTenantHealth(collegeId),
    // The suspension reason lives only in the audit log (see
    // suspendCollege) — the latest COLLEGE_SUSPENDED entry for this
    // college, if any.
    prisma.auditLog.findFirst({
      where: { collegeId, action: 'COLLEGE_SUSPENDED' },
      select: { newValue: true },
      orderBy: { createdAt: 'desc' },
    }),
    getCollegeAiUsage(collegeId),
  ])
  if (!college) return null
  const sub = college.subscriptions[0] ?? null
  const suspensionReason =
    suspension?.newValue &&
    typeof suspension.newValue === 'object' &&
    !Array.isArray(suspension.newValue)
      ? (((suspension.newValue as Record<string, unknown>).reason as string | undefined) ?? null)
      : null
  return {
    id: college.id,
    name: college.name,
    slug: college.slug,
    domain: college.domain,
    status: college.status,
    isDemo: college.isDemo,
    attendanceThreshold: college.attendanceThreshold,
    gradingScale: college.gradingScale,
    createdAt: college.createdAt.toISOString(),
    suspensionReason,
    subscription: sub
      ? {
          ...sub,
          currentPeriodStart: sub.currentPeriodStart?.toISOString() ?? null,
          currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
        }
      : null,
    invoices: college.invoices.map((i) => ({
      ...i,
      issuedAt: i.issuedAt.toISOString(),
      paidAt: i.paidAt?.toISOString() ?? null,
    })),
    health,
    aiUsage,
    branding: (() => {
      const b = parseCollegeSettings(college.settings).branding
      return {
        productName: b.productName,
        emailFrom: b.emailFrom,
        emailDomainVerified: b.emailDomainVerified,
      }
    })(),
  }
}

/** Active users of a college, for the impersonation target picker.
 * Only active, non-deleted accounts — impersonating a deactivated
 * user would show a dead account. */
export type TenantUserItem = { id: string; name: string; email: string; roles: Role[] }

export async function listTenantUsers(collegeId: string): Promise<TenantUserItem[]> {
  const users = await prisma.user.findMany({
    where: { collegeId, isActive: true, deletedAt: null },
    select: {
      id: true,
      name: true,
      email: true,
      roles: { select: { role: true } },
    },
    orderBy: { name: 'asc' },
  })
  return users.map((u) => ({ ...u, roles: u.roles.map((r) => r.role) }))
}

// ---------------------------------------------------------------------------
// Impersonation sessions (read side)
// ---------------------------------------------------------------------------

export type ImpersonationListItem = {
  id: string
  reason: string
  startedAt: string
  expiresAt: string
  endedAt: string | null
  status: 'ACTIVE' | 'ENDED' | 'EXPIRED'
  superAdminName: string
  targetName: string
  targetEmail: string
  targetRoles: Role[]
}

function toImpersonationListItem(
  row: {
    id: string
    reason: string
    startedAt: Date
    expiresAt: Date
    endedAt: Date | null
    superAdmin: { name: string }
    targetUser: { name: string; email: string; roles: { role: Role }[] }
  },
  now: Date,
): ImpersonationListItem {
  return {
    id: row.id,
    reason: row.reason,
    startedAt: row.startedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    status: row.endedAt ? 'ENDED' : row.expiresAt <= now ? 'EXPIRED' : 'ACTIVE',
    superAdminName: row.superAdmin.name,
    targetName: row.targetUser.name,
    targetEmail: row.targetUser.email,
    targetRoles: row.targetUser.roles.map((r) => r.role),
  }
}

const impersonationSelect = {
  id: true,
  reason: true,
  startedAt: true,
  expiresAt: true,
  endedAt: true,
  superAdmin: { select: { name: true } },
  targetUser: {
    select: { name: true, email: true, roles: { select: { role: true } } },
  },
} as const

/** Recent sessions for one college — active first, then ended/expired.
 * Used on the tenant detail page (super-admin) and the college
 * admin's Support access page. */
export async function listTenantImpersonations(
  collegeId: string,
  limit = 10,
): Promise<ImpersonationListItem[]> {
  const now = new Date()
  const rows = await prisma.impersonationSession.findMany({
    where: { collegeId },
    select: impersonationSelect,
    orderBy: { startedAt: 'desc' },
    take: limit,
  })
  return rows.map((r) => toImpersonationListItem(r, now))
}

export async function listCollegeImpersonations(
  collegeId: string,
  page: number,
): Promise<{ items: ImpersonationListItem[]; total: number; totalPages: number; page: number }> {
  const pageSize = 20
  const total = await prisma.impersonationSession.count({ where: { collegeId } })
  const { totalPages, safePage, skip, take } = paginate(total, page, pageSize)
  const now = new Date()
  const rows = await prisma.impersonationSession.findMany({
    where: { collegeId },
    select: impersonationSelect,
    orderBy: { startedAt: 'desc' },
    skip,
    take,
  })
  return {
    items: rows.map((r) => toImpersonationListItem(r, now)),
    total,
    totalPages,
    page: safePage,
  }
}

// ---------------------------------------------------------------------------
// Platform audit log
// ---------------------------------------------------------------------------

export type PlatformAuditItem = {
  id: string
  collegeId: string | null
  collegeName: string | null
  actorId: string | null
  actorName: string | null
  action: string
  entityType: string
  entityId: string
  createdAt: string
  /** Name of the super-admin behind the action, when it was taken
   * during a support (impersonation) session. */
  impersonatedBy: string | null
}

export async function listPlatformAudit(filter: {
  collegeId?: string
  action?: string
  page: number
}): Promise<{
  items: PlatformAuditItem[]
  total: number
  totalPages: number
  page: number
}> {
  const pageSize = 25
  const where = {
    ...(filter.collegeId ? { collegeId: filter.collegeId } : {}),
    ...(filter.action ? { action: filter.action } : {}),
  }
  const total = await prisma.auditLog.count({ where })
  const { totalPages, safePage, skip, take } = paginate(total, filter.page, pageSize)
  const rows = await prisma.auditLog.findMany({
    where,
    select: {
      id: true,
      collegeId: true,
      actorId: true,
      action: true,
      entityType: true,
      entityId: true,
      createdAt: true,
      // The impersonation marker lives in newValue (see writeAudit in
      // auth-lockout.ts) — the audit page renders it as a badge.
      newValue: true,
      college: { select: { name: true } },
      actor: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
    skip,
    take,
  })
  // The impersonation marker is merged FLAT into newValue by writeAudit
  // (see auth-lockout.ts): { ..., impersonatedBy, impersonationId }.
  // Resolve the distinct ids to names so the page shows a person, not
  // a UUID.
  const impersonatedByOf = (newValue: unknown): string | null => {
    if (!newValue || typeof newValue !== 'object' || Array.isArray(newValue)) return null
    const id = (newValue as Record<string, unknown>).impersonatedBy
    return typeof id === 'string' ? id : null
  }
  const impIds = [
    ...new Set(
      rows.map((r) => impersonatedByOf(r.newValue)).filter((id): id is string => id !== null),
    ),
  ]
  const impNames = new Map(
    (
      await prisma.user.findMany({
        where: { id: { in: impIds } },
        select: { id: true, name: true },
      })
    ).map((u) => [u.id, u.name]),
  )
  return {
    items: rows.map((r) => {
      const impId = impersonatedByOf(r.newValue)
      return {
        id: r.id,
        collegeId: r.collegeId,
        collegeName: r.college?.name ?? null,
        actorId: r.actorId,
        actorName: r.actor?.name ?? null,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        createdAt: r.createdAt.toISOString(),
        impersonatedBy: impId ? (impNames.get(impId) ?? impId) : null,
      }
    }),
    total,
    totalPages,
    page: safePage,
  }
}

/** Distinct audit actions, most frequent first — the action filter. */
export async function listAuditActions(): Promise<string[]> {
  const rows = await prisma.auditLog.groupBy({
    by: ['action'],
    _count: { _all: true },
  })
  // groupBy needs an orderBy when take is given, and it cannot order
  // by _count in this Prisma version's types — the action list is
  // tiny, so sort the most-used first in JS instead.
  rows.sort((a, b) => b._count._all - a._count._all)
  return rows.map((r) => r.action)
}
