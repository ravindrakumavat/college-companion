import { createHmac } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  PLANS,
  computeInvoiceAmounts,
  effectiveStatus,
  featureAllowed,
  formatInvoiceNumber,
  minimumPlanFor,
  nextInvoiceNumber,
  nextPeriod,
  parseInvoiceSequence,
  planHasFeature,
} from '@/lib/plans'
import { verifyCheckoutSignature, verifyWebhookSignature } from '@/lib/razorpay'

// Phase 5 E1: flat yearly pricing per college (students never pay),
// feature gates, GST split, lifecycle, invoice numbering, Razorpay
// signature verification.

describe('plan catalogue (flat pricing)', () => {
  it('prices are flat per college per year with seat caps', () => {
    expect(PLANS.CORE.pricePerYearPaise).toBe(49_999_00)
    expect(PLANS.CORE.studentCap).toBe(1000)
    expect(PLANS.PLUS.pricePerYearPaise).toBe(99_999_00)
    expect(PLANS.PLUS.studentCap).toBe(3000)
    expect(PLANS.PRO.pricePerYearPaise).toBe(1_49_999_00)
    expect(PLANS.PRO.studentCap).toBeNull()
  })

  it('feature gates nest Core ⊂ Plus ⊂ Pro', () => {
    expect(planHasFeature('CORE', 'attendance')).toBe(true)
    expect(planHasFeature('CORE', 'complaints')).toBe(false)
    expect(planHasFeature('PLUS', 'complaints')).toBe(true)
    expect(planHasFeature('PLUS', 'reports')).toBe(true)
    expect(planHasFeature('PLUS', 'ai-companion')).toBe(false)
    expect(planHasFeature('PRO', 'ai-companion')).toBe(true)
    expect(planHasFeature('PRO', 'sso')).toBe(true)
    expect(planHasFeature('PRO', 'calendar-feed')).toBe(true)
    expect(minimumPlanFor('complaints')).toBe('PLUS')
    expect(minimumPlanFor('ai-companion')).toBe('PRO')
    expect(minimumPlanFor('attendance')).toBe('CORE')
  })
})

describe('invoice amounts (flat + 18% GST)', () => {
  it('student count never changes the price', () => {
    const small = computeInvoiceAmounts({ plan: 'CORE', studentCount: 10 })
    const large = computeInvoiceAmounts({ plan: 'CORE', studentCount: 999 })
    expect(small.subtotalPaise).toBe(49_999_00)
    expect(large.subtotalPaise).toBe(small.subtotalPaise)
    expect(large.totalPaise).toBe(small.totalPaise)
  })

  it('intra-state splits CGST/SGST evenly and sums to GST', () => {
    const a = computeInvoiceAmounts({
      plan: 'PRO',
      studentCount: 500,
      collegeState: 'Maharashtra',
      sellerStateName: 'Maharashtra',
    })
    expect(a.subtotalPaise).toBe(1_49_999_00)
    expect(a.gstPaise).toBe(26_99_982)
    expect(a.cgstPaise + a.sgstPaise).toBe(a.gstPaise)
    expect(a.igstPaise).toBe(0)
    expect(a.totalPaise).toBe(a.subtotalPaise + a.gstPaise)
  })

  it('inter-state and unknown state use IGST', () => {
    const inter = computeInvoiceAmounts({
      plan: 'PLUS',
      studentCount: 100,
      collegeState: 'Karnataka',
      sellerStateName: 'Maharashtra',
    })
    expect(inter.igstPaise).toBe(inter.gstPaise)
    expect(inter.cgstPaise).toBe(0)
    const unknown = computeInvoiceAmounts({ plan: 'PLUS', studentCount: 100 })
    expect(unknown.igstPaise).toBe(unknown.gstPaise)
  })
})

describe('lifecycle', () => {
  const end = new Date('2026-12-31T00:00:00Z')
  it('active inside period, past-due in grace, lapsed after', () => {
    const sub = { status: 'ACTIVE' as const, currentPeriodEnd: end, graceDays: 14 }
    expect(effectiveStatus(sub, new Date('2026-12-30T00:00:00Z'))).toBe('ACTIVE')
    expect(effectiveStatus(sub, new Date('2027-01-10T00:00:00Z'))).toBe('PAST_DUE')
    expect(effectiveStatus(sub, new Date('2027-01-15T00:00:00Z'))).toBe('LAPSED')
  })

  it('trial/cancelled/lapsed stored statuses pass through', () => {
    expect(effectiveStatus({ status: 'TRIALING', currentPeriodEnd: end })).toBe('TRIALING')
    expect(effectiveStatus({ status: 'CANCELLED', currentPeriodEnd: null })).toBe('CANCELLED')
  })

  it('renewal extends from period end when early, from now when late', () => {
    const early = nextPeriod(end, new Date('2026-12-01T00:00:00Z'))
    expect(early.start).toEqual(end)
    const late = nextPeriod(end, new Date('2027-02-01T00:00:00Z'))
    expect(late.start).toEqual(new Date('2027-02-01T00:00:00Z'))
    expect(late.end.getTime() - late.start.getTime()).toBe(365 * 86_400_000)
  })
})

describe('featureAllowed semantics', () => {
  it('trial and legacy (no row) get everything', () => {
    expect(featureAllowed({ plan: 'CORE', status: 'TRIALING' }, 'ai-companion')).toBe(true)
    expect(featureAllowed(null, 'complaints')).toBe(true)
  })
  it('active gates by plan, past-due keeps plan features', () => {
    expect(featureAllowed({ plan: 'CORE', status: 'ACTIVE' }, 'complaints')).toBe(false)
    expect(featureAllowed({ plan: 'PLUS', status: 'PAST_DUE' }, 'complaints')).toBe(true)
  })
  it('lapsed/cancelled lose gated features', () => {
    expect(featureAllowed({ plan: 'PRO', status: 'LAPSED' }, 'attendance')).toBe(false)
    expect(featureAllowed({ plan: 'PRO', status: 'CANCELLED' }, 'reports')).toBe(false)
  })
})

describe('invoice numbering', () => {
  it('formats and parses CC-YYYY-####', () => {
    expect(formatInvoiceNumber(2026, 7)).toBe('CC-2026-0007')
    expect(parseInvoiceSequence('CC-2026-0007', 2026)).toBe(7)
    expect(parseInvoiceSequence('CC-2025-0007', 2026)).toBeNull()
    expect(parseInvoiceSequence('INV-2026-001', 2026)).toBeNull()
  })
  it('next is max+1 within the year', () => {
    expect(nextInvoiceNumber(['CC-2026-0001', 'CC-2026-0009', 'CC-2025-0099'], 2026)).toBe(
      'CC-2026-0010',
    )
    expect(nextInvoiceNumber([], 2027)).toBe('CC-2027-0001')
  })
})

describe('razorpay signatures', () => {
  const secret = 'test-webhook-secret'
  it('webhook HMAC verifies and rejects tampering', () => {
    const body = JSON.stringify({ event: 'payment.captured' })
    const sig = createHmac('sha256', secret).update(body).digest('hex')
    expect(verifyWebhookSignature(body, sig, secret)).toBe(true)
    expect(verifyWebhookSignature(body + ' ', sig, secret)).toBe(false)
    expect(verifyWebhookSignature(body, null, secret)).toBe(false)
    expect(verifyWebhookSignature(body, sig, undefined)).toBe(false)
  })
  it('checkout signature is HMAC of orderId|paymentId', () => {
    const sig = createHmac('sha256', 'key-secret').update('order_1|pay_1').digest('hex')
    expect(
      verifyCheckoutSignature({
        orderId: 'order_1',
        paymentId: 'pay_1',
        signature: sig,
        secret: 'key-secret',
      }),
    ).toBe(true)
    expect(
      verifyCheckoutSignature({
        orderId: 'order_1',
        paymentId: 'pay_2',
        signature: sig,
        secret: 'key-secret',
      }),
    ).toBe(false)
  })
})
