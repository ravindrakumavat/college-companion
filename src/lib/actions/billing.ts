'use server'

import { z } from 'zod'

import { prisma } from '@/lib/prisma'
import { bestEffort, type ActionResult } from '@/lib/action-result'
import { requireCollegeAdmin, requireSuperAdmin } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { issueInvoice, markInvoicePaid } from '@/lib/billing'
import {
  createRazorpayOrder,
  isRazorpayConfigured,
  razorpayKeyId,
  verifyCheckoutSignature,
} from '@/lib/razorpay'

// Billing actions (Phase 5, E1). College admin: start Razorpay
// checkout for an issued invoice, verify the checkout callback.
// Super-admin: issue invoices, record manual (bank transfer)
// payments, void invoices. Activation always goes through
// markInvoicePaid — one idempotent path.

export type CheckoutStart = ActionResult & {
  orderId?: string
  keyId?: string
  amountPaise?: number
  invoiceNumber?: string
}

export async function startCheckout(formData: FormData): Promise<CheckoutStart> {
  const ctx = await requireCollegeAdmin()
  if (!ctx) return { ok: false, message: 'College admin access required.' }
  if (ctx.impersonation) {
    return { ok: false, message: 'Billing is not available during a support session.' }
  }
  try {
    const invoiceId = z.string().min(1).parse(formData.get('invoiceId'))
    if (!isRazorpayConfigured()) {
      return {
        ok: false,
        message:
          'Online payment is not set up yet. Please pay by bank transfer and ask us to record it.',
      }
    }
    const invoice = await prisma.invoice.findFirst({
      where: { id: invoiceId, collegeId: ctx.collegeId },
    })
    if (!invoice) return { ok: false, message: 'Invoice not found.' }
    if (invoice.status === 'PAID') return { ok: false, message: 'This invoice is already paid.' }
    if (invoice.status === 'VOID') return { ok: false, message: 'This invoice was voided.' }
    const order = await createRazorpayOrder({
      amountPaise: invoice.amountPaise,
      receipt: invoice.invoiceNumber,
    })
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { razorpayOrderId: order.id, status: 'ISSUED' },
    })
    return {
      ok: true,
      message: 'Checkout ready.',
      orderId: order.id,
      keyId: razorpayKeyId() ?? undefined,
      amountPaise: invoice.amountPaise,
      invoiceNumber: invoice.invoiceNumber,
    }
  } catch (error) {
    console.error('Checkout start failed:', error)
    return { ok: false, message: 'Could not start checkout — try again.' }
  }
}

const verifySchema = z.object({
  invoiceId: z.string().min(1),
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
})

export async function verifyCheckoutPayment(formData: FormData): Promise<ActionResult> {
  const ctx = await requireCollegeAdmin()
  if (!ctx) return { ok: false, message: 'College admin access required.' }
  try {
    const parsed = verifySchema.safeParse({
      invoiceId: formData.get('invoiceId'),
      razorpayOrderId: formData.get('razorpayOrderId'),
      razorpayPaymentId: formData.get('razorpayPaymentId'),
      razorpaySignature: formData.get('razorpaySignature'),
    })
    if (!parsed.success) return { ok: false, message: 'Payment details were incomplete.' }
    const invoice = await prisma.invoice.findFirst({
      where: { id: parsed.data.invoiceId, collegeId: ctx.collegeId },
    })
    if (!invoice || invoice.razorpayOrderId !== parsed.data.razorpayOrderId) {
      return { ok: false, message: 'Payment could not be matched to this invoice.' }
    }
    const valid = verifyCheckoutSignature({
      orderId: parsed.data.razorpayOrderId,
      paymentId: parsed.data.razorpayPaymentId,
      signature: parsed.data.razorpaySignature,
      secret: process.env.RAZORPAY_KEY_SECRET?.trim(),
    })
    if (!valid) return { ok: false, message: 'Payment signature did not verify.' }
    await markInvoicePaid({
      invoiceId: invoice.id,
      razorpayPaymentId: parsed.data.razorpayPaymentId,
      actorId: ctx.user.id,
      via: 'razorpay-checkout',
    })
    return { ok: true, message: 'Payment received — your plan is active. Thank you!' }
  } catch (error) {
    console.error('Checkout verify failed:', error)
    return { ok: false, message: 'Could not verify the payment — contact support.' }
  }
}

// ---------------------------------------------------------------------------
// Super-admin
// ---------------------------------------------------------------------------

const issueSchema = z.object({
  collegeId: z.string().min(1),
  plan: z.enum(['CORE', 'PLUS', 'PRO']),
  studentCount: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(1).max(100000).optional(),
  ),
})

export async function issueInvoiceAction(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const parsed = issueSchema.safeParse({
      collegeId: formData.get('collegeId'),
      plan: formData.get('plan'),
      studentCount: formData.get('studentCount'),
    })
    if (!parsed.success) return { ok: false, message: 'Check the invoice details.' }
    const invoice = await issueInvoice({ ...parsed.data, actorId: ctx.user.id })
    return { ok: true, message: `Invoice ${invoice.invoiceNumber} issued.` }
  } catch (error) {
    console.error('Issue invoice failed:', error)
    return { ok: false, message: 'Could not issue the invoice — try again.' }
  }
}

export async function recordManualPayment(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const invoiceId = z.string().min(1).parse(formData.get('invoiceId'))
    const { alreadyPaid } = await markInvoicePaid({
      invoiceId,
      actorId: ctx.user.id,
      via: 'manual',
    })
    return {
      ok: true,
      message: alreadyPaid
        ? 'That invoice was already paid — nothing changed.'
        : 'Payment recorded — plan activated.',
    }
  } catch (error) {
    console.error('Manual payment failed:', error)
    return { ok: false, message: 'Could not record the payment — try again.' }
  }
}

export async function voidInvoice(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const invoiceId = z.string().min(1).parse(formData.get('invoiceId'))
    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } })
    if (!invoice) return { ok: false, message: 'Invoice not found.' }
    if (invoice.status === 'PAID') return { ok: false, message: 'A paid invoice cannot be voided.' }
    await prisma.invoice.update({ where: { id: invoiceId }, data: { status: 'VOID' } })
    await bestEffort('invoice void audit', () =>
      writeAudit({
        collegeId: invoice.collegeId,
        actorId: ctx.user.id,
        action: 'INVOICE_VOIDED',
        entityType: 'Invoice',
        entityId: invoiceId,
        previousValue: { status: invoice.status },
        newValue: { status: 'VOID' },
      }),
    )
    return { ok: true, message: `Invoice ${invoice.invoiceNumber} voided.` }
  } catch (error) {
    console.error('Void invoice failed:', error)
    return { ok: false, message: 'Could not void the invoice — try again.' }
  }
}
