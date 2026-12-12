import 'server-only'

import { prisma } from './prisma'
import {
  PLANS,
  computeInvoiceAmounts,
  effectiveStatus,
  nextInvoiceNumber,
  nextPeriod,
  type PlanId,
} from './plans'
import { writeAudit } from './auth-lockout'
import { bestEffort } from './action-result'

// Billing core (Phase 5, E1): invoice issuance and the one
// paid→activate path shared by Razorpay webhook, checkout callback
// verification and super-admin manual payment recording. Idempotent:
// marking an already-PAID invoice paid again changes nothing.

export async function countStudents(collegeId: string): Promise<number> {
  return prisma.userRole.count({ where: { collegeId, role: 'STUDENT' } })
}

export async function issueInvoice(input: {
  collegeId: string
  plan: PlanId
  studentCount?: number
  actorId: string | null
}) {
  const college = await prisma.college.findUnique({
    where: { id: input.collegeId },
    select: { id: true, state: true },
  })
  if (!college) throw new Error('College not found.')
  const subscription = await prisma.subscription.findUnique({
    where: { collegeId: input.collegeId },
    select: { id: true, studentLimit: true },
  })
  // Informational only — flat pricing, count never multiplies price.
  const studentCount = input.studentCount ?? (await countStudents(input.collegeId))
  const amounts = computeInvoiceAmounts({
    plan: input.plan,
    studentCount,
    collegeState: college.state,
  })
  const year = new Date().getFullYear()
  // Allocate the series number inside a transaction; the unique
  // (collegeId, invoiceNumber) constraint is the backstop, and the
  // count-then-create race window is tiny at college-billing volume.
  const invoice = await prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findMany({
      where: { invoiceNumber: { startsWith: `CC-${year}-` } },
      select: { invoiceNumber: true },
    })
    return tx.invoice.create({
      data: {
        collegeId: input.collegeId,
        subscriptionId: subscription?.id ?? null,
        invoiceNumber: nextInvoiceNumber(
          existing.map((i) => i.invoiceNumber),
          year,
        ),
        plan: input.plan,
        studentCount: amounts.studentCount,
        amountPaise: amounts.totalPaise,
        subtotalPaise: amounts.subtotalPaise,
        cgstPaise: amounts.cgstPaise,
        sgstPaise: amounts.sgstPaise,
        igstPaise: amounts.igstPaise,
        gstAmountPaise: amounts.gstPaise,
        status: 'ISSUED',
        dueAt: new Date(Date.now() + 14 * 86_400_000),
      },
    })
  })
  await bestEffort('invoice audit', () =>
    writeAudit({
      collegeId: input.collegeId,
      actorId: input.actorId,
      action: 'INVOICE_ISSUED',
      entityType: 'Invoice',
      entityId: invoice.id,
      newValue: {
        number: invoice.invoiceNumber,
        plan: input.plan,
        totalPaise: invoice.amountPaise,
      },
    }),
  )
  return invoice
}

/** Mark paid + activate/extend the subscription. Safe to call twice
 * (webhook retries, checkout callback + webhook both firing): the
 * second call sees PAID and returns without extending again. */
export async function markInvoicePaid(input: {
  invoiceId: string
  razorpayPaymentId?: string | null
  actorId: string | null
  via: 'razorpay-webhook' | 'razorpay-checkout' | 'manual'
}): Promise<{ alreadyPaid: boolean }> {
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id: input.invoiceId } })
    if (!invoice) throw new Error('Invoice not found.')
    if (invoice.status === 'PAID') return { alreadyPaid: true, collegeId: invoice.collegeId }
    if (invoice.status === 'VOID') throw new Error('A void invoice cannot be paid.')
    const now = new Date()
    const subscription = await tx.subscription.findUnique({
      where: { collegeId: invoice.collegeId },
    })
    const period = nextPeriod(subscription?.currentPeriodEnd ?? null, now)
    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        status: 'PAID',
        paidAt: now,
        razorpayPaymentId: input.razorpayPaymentId ?? invoice.razorpayPaymentId,
        periodStart: period.start,
        periodEnd: period.end,
      },
    })
    if (subscription) {
      await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          plan: invoice.plan ?? subscription.plan,
          status: 'ACTIVE',
          currentPeriodStart: period.start,
          currentPeriodEnd: period.end,
          // Seat cap comes from the flat plan; never shrink an
          // existing higher limit. Pro cap is unlimited (null).
          studentLimit: (() => {
            const cap = PLANS[invoice.plan ?? subscription.plan].studentCap
            if (cap === null) return null
            return Math.max(subscription.studentLimit ?? 0, cap)
          })(),
          // AI is a Pro feature; paying for Pro turns the switch on.
          aiEnabled: (invoice.plan ?? subscription.plan) === 'PRO' ? true : subscription.aiEnabled,
        },
      })
    } else {
      await tx.subscription.create({
        data: {
          collegeId: invoice.collegeId,
          plan: invoice.plan ?? 'CORE',
          status: 'ACTIVE',
          studentLimit: PLANS[invoice.plan ?? 'CORE'].studentCap,
          aiEnabled: invoice.plan === 'PRO',
          currentPeriodStart: period.start,
          currentPeriodEnd: period.end,
        },
      })
    }
    return { alreadyPaid: false, collegeId: invoice.collegeId }
  })
  if (!result.alreadyPaid) {
    await bestEffort('invoice paid audit', () =>
      writeAudit({
        collegeId: result.collegeId,
        actorId: input.actorId,
        action: 'INVOICE_PAID',
        entityType: 'Invoice',
        entityId: input.invoiceId,
        newValue: { via: input.via },
      }),
    )
  }
  return { alreadyPaid: result.alreadyPaid }
}

export type BillingOverview = {
  plan: PlanId | null
  status: string | null
  currentPeriodEnd: Date | null
  studentCount: number
  studentLimit: number | null
  storageUsedBytes: number
  storageLimitMb: number | null
  invoices: Awaited<ReturnType<typeof listInvoices>>
}

export async function listInvoices(collegeId: string) {
  return prisma.invoice.findMany({
    where: { collegeId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
}

export async function getBillingOverview(collegeId: string): Promise<BillingOverview> {
  const [subscription, studentCount, storage, invoices] = await Promise.all([
    prisma.subscription.findUnique({ where: { collegeId } }),
    countStudents(collegeId),
    prisma.file.aggregate({ where: { collegeId }, _sum: { sizeBytes: true } }).catch(() => null),
    listInvoices(collegeId),
  ])
  return {
    plan: subscription?.plan ?? null,
    status: subscription ? effectiveStatus(subscription) : null,
    currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
    studentCount,
    studentLimit: subscription?.studentLimit ?? null,
    storageUsedBytes: storage?._sum.sizeBytes ?? 0,
    storageLimitMb: subscription?.storageLimitMb ?? null,
    invoices,
  }
}
