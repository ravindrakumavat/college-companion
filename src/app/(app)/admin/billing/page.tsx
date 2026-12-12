import Link from 'next/link'

import { requireAuth } from '@/lib/auth-server'
import { getBillingOverview } from '@/lib/billing'
import { PLANS, PLAN_ORDER, formatInr } from '@/lib/plans'
import { isRazorpayConfigured } from '@/lib/razorpay'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { GlassCard } from '@/components/shared/glass-card'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { PayInvoiceButton } from './pay-invoice-button'

// Admin billing (Phase 5, E1): current plan + usage vs limits,
// invoices with online payment (Razorpay test/live keys plug in via
// env; without keys the page says so and bank transfer + manual
// recording is the path). Flat yearly pricing per college — students
// never pay.
export default async function AdminBillingPage() {
  const ctx = await requireAuth('/admin/billing')
  if (!ctx.roles.includes('COLLEGE_ADMIN') || !ctx.collegeId) {
    return (
      <AdminOnlyNotice
        title="Billing is for college admins"
        description="Plan, invoices and renewal for your college."
        body="You are signed in without a college admin account. Ask your college admin about the subscription."
      />
    )
  }
  const overview = await getBillingOverview(ctx.collegeId)
  const plan = overview.plan ? PLANS[overview.plan] : null
  const onlinePayment = isRazorpayConfigured()

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Billing"
        description="Flat yearly pricing per college — students never pay. GST 18% applies on invoices."
      />

      <GlassCard className="p-6">
        <h2 className="text-lg font-semibold">Current plan</h2>
        {plan ? (
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Plan</dt>
              <dd className="mt-1 font-medium">
                {plan.name} — {formatInr(plan.pricePerYearPaise)}/year + GST
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="mt-1">
                <Badge variant="secondary">{overview.status}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Students</dt>
              <dd className="mt-1 font-medium">
                {overview.studentCount}
                {overview.studentLimit !== null ? ` of ${overview.studentLimit}` : ' (unlimited)'}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Renews / ends</dt>
              <dd className="mt-1 font-medium">
                {overview.currentPeriodEnd
                  ? overview.currentPeriodEnd.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      timeZone: 'Asia/Kolkata',
                    })
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Storage</dt>
              <dd className="mt-1 font-medium">
                {(overview.storageUsedBytes / 1024 / 1024).toFixed(1)} MB
                {overview.storageLimitMb !== null ? ` of ${overview.storageLimitMb} MB` : ''}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-2 text-sm">
            No subscription yet. Contact us to choose a plan — everything keeps working meanwhile.
          </p>
        )}
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {PLAN_ORDER.map((id) => (
            <div
              key={id}
              className={`rounded-xl border p-4 ${overview.plan === id ? 'border-primary' : ''}`}
            >
              <p className="font-semibold">{PLANS[id].name}</p>
              <p className="mt-1 text-sm">{formatInr(PLANS[id].pricePerYearPaise)}/year + GST</p>
              <p className="text-muted-foreground mt-1 text-xs">
                {PLANS[id].studentCap !== null
                  ? `Up to ${PLANS[id].studentCap.toLocaleString('en-IN')} students`
                  : 'Unlimited students'}
              </p>
            </div>
          ))}
        </div>
        {!onlinePayment ? (
          <p className="text-muted-foreground mt-4 text-sm">
            Online payment is not set up yet — pay by bank transfer and we will record it and
            activate your plan.
          </p>
        ) : null}
      </GlassCard>

      <GlassCard className="overflow-hidden">
        <div className="p-6 pb-3">
          <h2 className="text-lg font-semibold">Invoices</h2>
        </div>
        {overview.invoices.length === 0 ? (
          <p className="p-6 pt-0 text-sm">No invoices yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs tracking-wide uppercase">
                  <th className="px-6 py-3 font-medium">Invoice</th>
                  <th className="px-6 py-3 font-medium">Plan</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                  <th className="px-6 py-3 text-right font-medium">Total (incl. GST)</th>
                  <th className="px-6 py-3 font-medium">Issued</th>
                  <th className="px-6 py-3 font-medium"> </th>
                </tr>
              </thead>
              <tbody>
                {overview.invoices.map((inv) => (
                  <tr key={inv.id} className="border-b last:border-0">
                    <td className="px-6 py-3 font-mono text-xs">
                      <Link
                        href={`/admin/billing/invoice/${inv.id}`}
                        className="underline-offset-2 hover:underline"
                      >
                        {inv.invoiceNumber}
                      </Link>
                    </td>
                    <td className="px-6 py-3">{inv.plan ?? '—'}</td>
                    <td className="px-6 py-3">
                      <Badge variant="secondary">{inv.status}</Badge>
                    </td>
                    <td className="px-6 py-3 text-right">{formatInr(inv.amountPaise)}</td>
                    <td className="px-6 py-3">
                      {inv.issuedAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </td>
                    <td className="px-6 py-3 text-right">
                      {onlinePayment && (inv.status === 'ISSUED' || inv.status === 'OVERDUE') ? (
                        <PayInvoiceButton invoiceId={inv.id} />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  )
}
