// Pricing-page derivation (Phase 5, E4). Everything the public
// pricing/landing pages show is derived from src/lib/plans.ts —
// the single source of truth — so a price change there updates
// marketing, gates and invoices together. Pure module, unit-tested.

import {
  FEATURE_LABELS,
  GST_RATE,
  PLANS,
  PLAN_ORDER,
  planHasFeature,
  type Feature,
  type PlanId,
} from '@/lib/plans'

/** Display order for the comparison table: core academic tools
 * first, then Plus, then Pro — matching how the gates layer. */
export const FEATURE_ORDER: Feature[] = [
  'attendance',
  'assignments',
  'timetable',
  'notes',
  'announcements',
  'complaints',
  'notifications',
  'reports',
  'ai-companion',
  'sso',
  'calendar-feed',
  'white-label',
]

/** Whole-rupee display for marketing (₹49,999, not ₹49,999.00).
 * Invoices keep formatInr's paise precision. */
export function formatWholeInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`
}

export type PlanCard = {
  id: PlanId
  name: string
  priceLabel: string
  periodLabel: string
  studentCapLabel: string
  /** Features this plan adds over the previous tier (all of them
   * for Core), in display order. */
  includedFeatures: string[]
}

export function planCards(): PlanCard[] {
  return PLAN_ORDER.map((id, index) => {
    const plan = PLANS[id]
    const previous = index > 0 ? PLANS[PLAN_ORDER[index - 1]] : null
    const included = FEATURE_ORDER.filter(
      (feature) =>
        planHasFeature(id, feature) && !(previous && previous.features.includes(feature)),
    )
    return {
      id,
      name: plan.name,
      priceLabel: formatWholeInr(plan.pricePerYearPaise),
      periodLabel: 'per college, per year',
      studentCapLabel:
        plan.studentCap === null
          ? 'Unlimited students'
          : `Up to ${plan.studentCap.toLocaleString('en-IN')} students`,
      includedFeatures: included.map((feature) => FEATURE_LABELS[feature]),
    }
  })
}

export type ComparisonRow = {
  feature: Feature
  label: string
  /** One boolean per plan, in PLAN_ORDER. */
  included: boolean[]
}

export function comparisonRows(): ComparisonRow[] {
  return FEATURE_ORDER.map((feature) => ({
    feature,
    label: FEATURE_LABELS[feature],
    included: PLAN_ORDER.map((id) => planHasFeature(id, feature)),
  }))
}

/** "Plus 18% GST" — derived from GST_RATE so the note can never
 * disagree with invoice maths. */
export function gstNote(): string {
  return `Prices exclude GST. ${Math.round(GST_RATE * 100)}% GST is added on the invoice (CGST + SGST within Maharashtra, IGST otherwise).`
}
