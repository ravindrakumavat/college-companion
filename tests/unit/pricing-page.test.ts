import { describe, expect, it } from 'vitest'

import { FEATURE_LABELS, PLANS, PLAN_ORDER } from '@/lib/plans'
import { FEATURE_ORDER, comparisonRows, formatWholeInr, gstNote, planCards } from '@/lib/pricing'

// Phase 5, E4: the public pricing page derives everything from
// plans.ts. These tests pin that derivation so marketing copy can
// never drift from the gates/invoices.

describe('formatWholeInr', () => {
  it('formats whole rupees with Indian grouping', () => {
    expect(formatWholeInr(49_999_00)).toBe('₹49,999')
    expect(formatWholeInr(1_49_999_00)).toBe('₹1,49,999')
  })
})

describe('planCards', () => {
  it('shows flat per-college prices from the catalogue', () => {
    const cards = planCards()
    expect(cards.map((c) => c.id)).toEqual(PLAN_ORDER)
    for (const card of cards) {
      expect(card.priceLabel).toBe(formatWholeInr(PLANS[card.id].pricePerYearPaise))
      expect(card.periodLabel).toBe('per college, per year')
    }
  })

  it('labels student caps, unlimited for Pro', () => {
    const byId = Object.fromEntries(planCards().map((c) => [c.id, c]))
    expect(byId.CORE.studentCapLabel).toBe('Up to 1,000 students')
    expect(byId.PLUS.studentCapLabel).toBe('Up to 3,000 students')
    expect(byId.PRO.studentCapLabel).toBe('Unlimited students')
  })

  it('lists only the features each tier adds', () => {
    const byId = Object.fromEntries(planCards().map((c) => [c.id, c]))
    expect(byId.CORE.includedFeatures).toContain(FEATURE_LABELS.attendance)
    expect(byId.CORE.includedFeatures).not.toContain(FEATURE_LABELS.complaints)
    expect(byId.PLUS.includedFeatures).toContain(FEATURE_LABELS.complaints)
    expect(byId.PLUS.includedFeatures).not.toContain(FEATURE_LABELS.attendance)
    expect(byId.PRO.includedFeatures).toContain(FEATURE_LABELS['ai-companion'])
    expect(byId.PRO.includedFeatures).not.toContain(FEATURE_LABELS.complaints)
  })
})

describe('comparisonRows', () => {
  it('covers every feature exactly once, in display order', () => {
    const rows = comparisonRows()
    expect(rows.map((r) => r.feature)).toEqual(FEATURE_ORDER)
    expect(new Set(rows.map((r) => r.feature)).size).toBe(Object.keys(FEATURE_LABELS).length)
  })

  it('matches the gate map for every plan', () => {
    for (const row of comparisonRows()) {
      PLAN_ORDER.forEach((id, index) => {
        expect(row.included[index]).toBe(PLANS[id].features.includes(row.feature))
      })
    }
  })

  it('is monotonic: a higher tier never loses a feature', () => {
    for (const row of comparisonRows()) {
      const firstIncluded = row.included.indexOf(true)
      if (firstIncluded >= 0) {
        expect(row.included.slice(firstIncluded)).toEqual(
          row.included.slice(firstIncluded).map(() => true),
        )
      }
    }
  })
})

describe('gstNote', () => {
  it('states the invoice GST rate', () => {
    expect(gstNote()).toContain('18% GST')
  })
})
