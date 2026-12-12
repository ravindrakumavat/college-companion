// Plan catalogue (Phase 5, E1). Single source of truth for pricing
// and feature gates — Ravindra changes numbers here, nowhere else.
// Pure module (no server-only, no DB) so pricing pages, gates and
// tests all read the same catalogue.

export type PlanId = 'CORE' | 'PLUS' | 'PRO'

export type Feature =
  | 'attendance'
  | 'assignments'
  | 'timetable'
  | 'notes'
  | 'announcements'
  | 'complaints'
  | 'notifications' // email + web push delivery (in-app always on)
  | 'reports'
  | 'ai-companion'
  | 'sso'
  | 'calendar-feed'
  | 'white-label' // hide "Powered by College Companion" (E3)

export type PlanDef = {
  id: PlanId
  name: string
  /** Flat price per college per year, in paise, before GST.
   * Students never pay; student count is a cap, not a multiplier
   * (Ravindra, 2026-12-12). */
  pricePerYearPaise: number
  /** Seat cap included in the flat price; null = unlimited. */
  studentCap: number | null
  features: Feature[]
}

const CORE_FEATURES: Feature[] = [
  'attendance',
  'assignments',
  'timetable',
  'notes',
  'announcements',
]
const PLUS_FEATURES: Feature[] = [...CORE_FEATURES, 'complaints', 'notifications', 'reports']
const PRO_FEATURES: Feature[] = [
  ...PLUS_FEATURES,
  'ai-companion',
  'sso',
  'calendar-feed',
  'white-label',
]

export const PLANS: Record<PlanId, PlanDef> = {
  CORE: {
    id: 'CORE',
    name: 'Core',
    pricePerYearPaise: 49_999_00,
    studentCap: 1000,
    features: CORE_FEATURES,
  },
  PLUS: {
    id: 'PLUS',
    name: 'Plus',
    pricePerYearPaise: 99_999_00,
    studentCap: 3000,
    features: PLUS_FEATURES,
  },
  PRO: {
    id: 'PRO',
    name: 'Pro',
    pricePerYearPaise: 1_49_999_00,
    studentCap: null,
    features: PRO_FEATURES,
  },
}

export const PLAN_ORDER: PlanId[] = ['CORE', 'PLUS', 'PRO']

export function planHasFeature(plan: PlanId, feature: Feature): boolean {
  return PLANS[plan].features.includes(feature)
}

/** Cheapest plan that includes the feature (for upgrade messages). */
export function minimumPlanFor(feature: Feature): PlanId {
  for (const id of PLAN_ORDER) {
    if (planHasFeature(id, feature)) return id
  }
  return 'PRO'
}

export const FEATURE_LABELS: Record<Feature, string> = {
  attendance: 'Attendance',
  assignments: 'Assignments',
  timetable: 'Timetable',
  notes: 'Notes',
  announcements: 'Announcements',
  complaints: 'Complaints',
  notifications: 'Email and push notifications',
  reports: 'Reports',
  'ai-companion': 'AI companion',
  sso: 'Single sign-on',
  'calendar-feed': 'Calendar feed',
  'white-label': 'White-labelling',
}

export function upgradeMessage(feature: Feature): string {
  const plan = PLANS[minimumPlanFor(feature)]
  return `${FEATURE_LABELS[feature]} is part of the ${plan.name} plan. Ask your college admin to upgrade.`
}

// ---------------------------------------------------------------------------
// Pricing + GST (18%). Intra-state (college state == seller state):
// CGST 9% + SGST 9%. Inter-state: IGST 18%. Unknown college state is
// treated as inter-state (IGST) — the safe default for a seller who
// cannot prove place of supply is their own state.
// ---------------------------------------------------------------------------

export const GST_RATE = 0.18

export type InvoiceAmounts = {
  studentCount: number
  subtotalPaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  gstPaise: number
  totalPaise: number
}

export function sellerState(): string {
  return process.env.SELLER_STATE?.trim() || 'Maharashtra'
}

function normaliseState(state: string | null | undefined): string {
  return (state ?? '').trim().toLowerCase()
}

export function computeInvoiceAmounts(input: {
  plan: PlanId
  studentCount: number
  collegeState?: string | null
  sellerStateName?: string
}): InvoiceAmounts {
  const studentCount = Math.max(0, Math.floor(input.studentCount))
  // Flat plan price; studentCount is informational (usage vs cap).
  const subtotalPaise = PLANS[input.plan].pricePerYearPaise
  const gstPaise = Math.round(subtotalPaise * GST_RATE)
  const intraState =
    normaliseState(input.collegeState) !== '' &&
    normaliseState(input.collegeState) === normaliseState(input.sellerStateName ?? sellerState())
  if (intraState) {
    // Split evenly; odd paisa goes to CGST so the parts sum to gstPaise.
    const sgstPaise = Math.floor(gstPaise / 2)
    return {
      studentCount,
      subtotalPaise,
      cgstPaise: gstPaise - sgstPaise,
      sgstPaise,
      igstPaise: 0,
      gstPaise,
      totalPaise: subtotalPaise + gstPaise,
    }
  }
  return {
    studentCount,
    subtotalPaise,
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: gstPaise,
    gstPaise,
    totalPaise: subtotalPaise + gstPaise,
  }
}

export function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

// ---------------------------------------------------------------------------
// Subscription lifecycle (pure transitions; server code persists).
// TRIALING = pilot/evaluation, all features on (see subscription.ts).
// ACTIVE = paid period. PAST_DUE = period ended, inside grace days,
// still fully usable. LAPSED = grace over, read-only, never deleted.
// CANCELLED = platform-ended, also read-only.
// ---------------------------------------------------------------------------

export type SubscriptionStatusId = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'LAPSED' | 'CANCELLED'

export const DEFAULT_GRACE_DAYS = 14
export const PERIOD_DAYS = 365

/** Effective status at `now`, derived from stored status + period end.
 * Stored status is only rewritten on payment/platform action; reads
 * always go through this so a period that quietly expired yesterday
 * is already past-due/lapsed without a cron having to flip rows. */
export function effectiveStatus(
  sub: { status: SubscriptionStatusId; currentPeriodEnd: Date | null; graceDays?: number },
  now: Date = new Date(),
): SubscriptionStatusId {
  if (sub.status === 'TRIALING' || sub.status === 'CANCELLED' || sub.status === 'LAPSED') {
    return sub.status
  }
  if (!sub.currentPeriodEnd) return sub.status
  if (now <= sub.currentPeriodEnd) return 'ACTIVE'
  const graceEnd = new Date(
    sub.currentPeriodEnd.getTime() + (sub.graceDays ?? DEFAULT_GRACE_DAYS) * 86_400_000,
  )
  return now <= graceEnd ? 'PAST_DUE' : 'LAPSED'
}

export function isReadOnlyStatus(status: SubscriptionStatusId): boolean {
  return status === 'LAPSED' || status === 'CANCELLED'
}

/** Feature access decision. Trial = full access (pilot evaluates
 * everything; the plan field records what they will pay for).
 * Read-only statuses keep reads but no gated feature writes; the
 * caller decides read vs write. No subscription row = legacy tenant
 * from before billing: full access, never break an existing college
 * because a row is missing (platform can create the row). */
export function featureAllowed(
  sub: { plan: PlanId; status: SubscriptionStatusId } | null,
  feature: Feature,
): boolean {
  if (!sub) return true
  if (sub.status === 'TRIALING') return true
  if (isReadOnlyStatus(sub.status)) return false
  return planHasFeature(sub.plan, feature)
}

/** New period after a payment: extends from the later of now and the
 * current period end, so early renewal never loses paid days. */
export function nextPeriod(
  currentPeriodEnd: Date | null,
  now: Date = new Date(),
): { start: Date; end: Date } {
  const start = currentPeriodEnd && currentPeriodEnd > now ? currentPeriodEnd : now
  return { start, end: new Date(start.getTime() + PERIOD_DAYS * 86_400_000) }
}

// ---------------------------------------------------------------------------
// Invoice numbering: CC-YYYY-####, sequential per calendar year across
// all colleges (GST invoice series). Pure formatting/parsing; the
// server allocates inside a transaction counting that year's rows.
// ---------------------------------------------------------------------------

export function formatInvoiceNumber(year: number, sequence: number): string {
  return `CC-${year}-${String(sequence).padStart(4, '0')}`
}

export function parseInvoiceSequence(invoiceNumber: string, year: number): number | null {
  const match = new RegExp(`^CC-${year}-(\\d+)$`).exec(invoiceNumber)
  return match ? Number.parseInt(match[1], 10) : null
}

export function nextInvoiceNumber(existing: string[], year: number): string {
  let max = 0
  for (const n of existing) {
    const seq = parseInvoiceSequence(n, year)
    if (seq !== null && seq > max) max = seq
  }
  return formatInvoiceNumber(year, max + 1)
}
