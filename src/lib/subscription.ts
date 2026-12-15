import 'server-only'

import { cache } from 'react'

import { prisma } from './prisma'
import {
  effectiveStatus,
  featureAllowed,
  isReadOnlyStatus,
  upgradeMessage,
  type Feature,
  type PlanId,
  type SubscriptionStatusId,
} from './plans'

// Subscription state + feature gates (Phase 5, E1). One reader every
// gate goes through so trial/legacy/lapsed semantics live in exactly
// one place (pure rules in plans.ts, tested there):
// - TRIALING: full access (pilot evaluates everything).
// - ACTIVE / PAST_DUE (grace): plan feature gates apply.
// - LAPSED / CANCELLED: read-only — writes refused, reads/exports ok.
// - No subscription row: legacy tenant, full access (never break an
//   existing college because billing rows are missing).

export type SubscriptionState = {
  plan: PlanId
  status: SubscriptionStatusId
  storedStatus: SubscriptionStatusId
  readOnly: boolean
  studentLimit: number | null
  storageLimitMb: number | null
  aiEnabled: boolean
  aiDailyCap: number
  currentPeriodEnd: Date | null
  graceDays: number
} | null

// Request-cached: layout banner + shell branding + gates share one read.
export const getSubscriptionState = cache(
  async (collegeId: string | null): Promise<SubscriptionState> => {
    if (!collegeId) return null
    const sub = await prisma.subscription.findUnique({
      where: { collegeId },
      select: {
        plan: true,
        status: true,
        studentLimit: true,
        storageLimitMb: true,
        aiEnabled: true,
        aiDailyCap: true,
        currentPeriodEnd: true,
        graceDays: true,
      },
    })
    if (!sub) return null
    const status = effectiveStatus(sub)
    return {
      plan: sub.plan,
      status,
      storedStatus: sub.status,
      readOnly: isReadOnlyStatus(status),
      studentLimit: sub.studentLimit,
      storageLimitMb: sub.storageLimitMb,
      aiEnabled: sub.aiEnabled,
      aiDailyCap: sub.aiDailyCap,
      currentPeriodEnd: sub.currentPeriodEnd,
      graceDays: sub.graceDays,
    }
  },
)

export const READ_ONLY_MESSAGE =
  'Your college subscription has lapsed, so College Companion is read-only. Your data is safe — ask your college admin to renew to make changes again.'

/** Gate for a feature WRITE. Returns a refusal message or null.
 * Reads of already-existing data are not gated here (a college that
 * downgrades keeps seeing its complaints/reports history; only new
 * gated activity stops) — except reports generation, which is the
 * feature itself and is gated at the page. */
export async function featureGateError(
  collegeId: string | null,
  feature: Feature,
): Promise<string | null> {
  const state = await getSubscriptionState(collegeId)
  if (state?.readOnly) return READ_ONLY_MESSAGE
  if (!featureAllowed(state, feature)) return upgradeMessage(feature)
  return null
}

/** Read-only gate for general writes (attendance, assignments, …).
 * Applied at high-traffic write actions; the banner explains why. */
export async function readOnlyError(collegeId: string | null): Promise<string | null> {
  const state = await getSubscriptionState(collegeId)
  return state?.readOnly ? READ_ONLY_MESSAGE : null
}

/** Boolean form for dispatch paths (email/push) that suppress
 * silently with a delivery-log reason instead of refusing a user. */
export async function collegeHasFeature(collegeId: string, feature: Feature): Promise<boolean> {
  const state = await getSubscriptionState(collegeId)
  if (state?.readOnly) return false
  return featureAllowed(state, feature)
}
