import { notFound } from 'next/navigation'

import { requireAuth } from '@/lib/auth-server'
import { prisma } from '@/lib/prisma'
import { PLANS, formatInr, sellerState } from '@/lib/plans'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'

// Printable GST invoice (Phase 5, E1). HTML + print CSS instead of a
// PDF dependency: the browser's Print → Save as PDF is the export.
// Seller GSTIN comes from SELLER_GSTIN env (placeholder until
// registration); flat plan price + 18% GST split CGST/SGST or IGST.
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAuth('/admin/billing')
  if (!ctx.roles.includes('COLLEGE_ADMIN') || !ctx.collegeId) {
    return <AdminOnlyNotice title="Invoices are for college admins" />
  }
  const { id } = await params
  const invoice = await prisma.invoice.findFirst({
    where: { id, collegeId: ctx.collegeId },
    include: { college: { select: { name: true, state: true, gstin: true } } },
  })
  if (!invoice) notFound()

  const sellerGstin = process.env.SELLER_GSTIN?.trim() || 'GSTIN pending registration'
  const planName = invoice.plan ? PLANS[invoice.plan].name : 'College Companion'

  return (
    <div className="mx-auto max-w-3xl space-y-6 print:max-w-none">
      <style>{`@media print { body * { visibility: hidden; } #invoice-print, #invoice-print * { visibility: visible; } #invoice-print { position: absolute; inset: 0; } }`}</style>
      <div id="invoice-print" className="rounded-xl border bg-white p-8 text-neutral-900">
        <div className="flex items-start justify-between gap-6">
          <div>
            <h1 className="text-2xl font-semibold">Tax Invoice</h1>
            <p className="mt-1 text-sm text-neutral-600">College Companion</p>
            <p className="text-sm text-neutral-600">
              {sellerState()} · {sellerGstin}
            </p>
          </div>
          <dl className="text-right text-sm">
            <dt className="text-neutral-500">Invoice</dt>
            <dd className="font-mono font-medium">{invoice.invoiceNumber}</dd>
            <dt className="mt-2 text-neutral-500">Issued</dt>
            <dd>{invoice.issuedAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</dd>
            <dt className="mt-2 text-neutral-500">Status</dt>
            <dd className="font-medium">{invoice.status}</dd>
          </dl>
        </div>

        <div className="mt-8 text-sm">
          <p className="text-neutral-500">Billed to</p>
          <p className="mt-1 font-medium">{invoice.college.name}</p>
          {invoice.college.state ? <p>{invoice.college.state}</p> : null}
          {invoice.college.gstin ? <p>GSTIN {invoice.college.gstin}</p> : null}
        </div>

        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs tracking-wide text-neutral-500 uppercase">
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b">
              <td className="py-3">
                College Companion {planName} plan — flat yearly subscription
                {invoice.studentCount !== null
                  ? ` (${invoice.studentCount.toLocaleString('en-IN')} students enrolled)`
                  : ''}
                {invoice.periodStart && invoice.periodEnd
                  ? `, ${invoice.periodStart.toLocaleDateString('en-IN')} – ${invoice.periodEnd.toLocaleDateString('en-IN')}`
                  : ''}
              </td>
              <td className="py-3 text-right">{formatInr(invoice.subtotalPaise)}</td>
            </tr>
            {invoice.cgstPaise > 0 ? (
              <tr>
                <td className="py-2 text-neutral-600">CGST @ 9%</td>
                <td className="py-2 text-right">{formatInr(invoice.cgstPaise)}</td>
              </tr>
            ) : null}
            {invoice.sgstPaise > 0 ? (
              <tr>
                <td className="py-2 text-neutral-600">SGST @ 9%</td>
                <td className="py-2 text-right">{formatInr(invoice.sgstPaise)}</td>
              </tr>
            ) : null}
            {invoice.igstPaise > 0 ? (
              <tr>
                <td className="py-2 text-neutral-600">IGST @ 18%</td>
                <td className="py-2 text-right">{formatInr(invoice.igstPaise)}</td>
              </tr>
            ) : null}
            <tr className="border-t font-semibold">
              <td className="py-3">Total</td>
              <td className="py-3 text-right">{formatInr(invoice.amountPaise)}</td>
            </tr>
          </tbody>
        </table>

        {invoice.paidAt ? (
          <p className="mt-6 text-sm text-neutral-600">
            Paid on {invoice.paidAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
            {invoice.razorpayPaymentId ? ` · Payment ${invoice.razorpayPaymentId}` : ''}
          </p>
        ) : null}
      </div>
      <p className="text-muted-foreground text-sm print:hidden">
        Use your browser&apos;s Print → Save as PDF to download this invoice.
      </p>
    </div>
  )
}
