import type { Metadata } from 'next'
import Link from 'next/link'
import { Check, Minus } from 'lucide-react'

import { PublicShell } from '@/components/marketing/public-shell'
import { PLAN_ORDER, PLANS } from '@/lib/plans'
import { comparisonRows, gstNote, planCards } from '@/lib/pricing'
import { cn } from '@/lib/utils'

// Pricing (Phase 5, E4). Every number and tick below is derived
// from src/lib/plans.ts via src/lib/pricing.ts — the same catalogue
// that drives feature gates and GST invoices. Flat yearly fee per
// college (Ravindra, 2026-12-12); students never pay.

export const metadata: Metadata = {
  title: 'Pricing — College Companion',
  description:
    'Flat yearly pricing per college: Core, Plus and Pro. Students never pay. Free pilot: one department, one term.',
  openGraph: {
    title: 'Pricing — College Companion',
    description:
      'Flat yearly pricing per college, students never pay. Free pilot: one department, one term.',
    type: 'website',
  },
}

export default function PricingPage() {
  const cards = planCards()
  const rows = comparisonRows()

  return (
    <PublicShell>
      <div className="mx-auto max-w-4xl pt-20 text-center sm:pt-28">
        <span className="cal-chip">Pricing</span>
        <h1 className="cal-h1 animate-heading mt-6">One flat yearly fee per college.</h1>
        <p className="cal-lead mx-auto mt-6 max-w-2xl">
          Students never pay, and the price does not rise with every admission — each plan covers
          your whole college up to its student limit. Start with a{' '}
          <strong className="text-foreground">free pilot: one department, one term</strong>, then
          pick the plan that fits.
        </p>
      </div>

      <div className="mx-auto mt-16 grid max-w-6xl gap-4 pb-4 lg:grid-cols-3">
        {cards.map((card, index) => (
          <section
            key={card.id}
            aria-label={`${card.name} plan`}
            className={cn(
              'animate-rise rounded-3xl border p-8',
              card.id === 'PLUS'
                ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                : 'border-border bg-card',
            )}
          >
            <h2 className="text-xl font-semibold tracking-[-0.01em]">
              {card.name}
              {card.id === 'PLUS' ? (
                <span className="ml-2.5 align-middle text-[11px] font-semibold tracking-[0.06em] uppercase opacity-60">
                  Most popular
                </span>
              ) : null}
            </h2>
            <p className="mt-3">
              <span className="text-6xl font-semibold tracking-[-0.03em]">{card.priceLabel}</span>
            </p>
            <p
              className={cn(
                'mt-2 text-base',
                card.id === 'PLUS'
                  ? 'text-neutral-400 dark:text-neutral-500'
                  : 'text-muted-foreground',
              )}
            >
              {card.periodLabel} · {card.studentCapLabel}
            </p>
            <p className="mt-7 text-[15px] font-semibold">
              {index === 0 ? 'Includes' : `Everything in ${cards[index - 1].name}, plus`}
            </p>
            <ul className="mt-3 space-y-2.5 text-base">
              {card.includedFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <Check className="mt-1 h-[18px] w-[18px] shrink-0" aria-hidden />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/request-access"
              className={cn(
                'mt-8 inline-flex h-[52px] w-full items-center justify-center rounded-[14px] px-4 text-base font-medium transition-colors duration-150',
                card.id === 'PLUS'
                  ? 'bg-white text-neutral-900 hover:bg-neutral-200 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-700'
                  : 'border-border border hover:border-neutral-300 hover:bg-neutral-50 dark:hover:border-neutral-600 dark:hover:bg-neutral-800',
              )}
            >
              Start with the free pilot
            </Link>
          </section>
        ))}
      </div>

      <p className="text-muted-foreground mx-auto mt-6 max-w-2xl text-center text-sm">
        {gstNote()} Invoices are GST-compliant and payable online or by bank transfer. If a plan
        lapses, your college keeps read access to its data — records are never deleted because a
        payment is late.
      </p>

      <section aria-label="Feature comparison" className="mx-auto mt-24 max-w-4xl pb-24">
        <h2 className="text-4xl font-semibold tracking-[-0.03em]">Compare plans</h2>
        <div className="border-border mt-8 overflow-x-auto rounded-3xl border">
          <table className="w-full text-left text-base">
            <thead>
              <tr className="bg-muted border-b">
                <th scope="col" className="px-4 py-3 font-medium">
                  Feature
                </th>
                {PLAN_ORDER.map((id) => (
                  <th key={id} scope="col" className="px-4 py-3 text-center font-medium">
                    {PLANS[id].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.feature} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-3 font-normal">
                    {row.label}
                  </th>
                  {row.included.map((included, index) => (
                    <td key={PLAN_ORDER[index]} className="px-4 py-3 text-center">
                      {included ? (
                        <Check
                          className="text-primary mx-auto h-4 w-4"
                          aria-label={`Included in ${PLANS[PLAN_ORDER[index]].name}`}
                        />
                      ) : (
                        <Minus
                          className="text-muted-foreground/50 mx-auto h-4 w-4"
                          aria-label={`Not in ${PLANS[PLAN_ORDER[index]].name}`}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-muted">
                <th scope="row" className="px-4 py-3 font-normal">
                  Student limit
                </th>
                {cards.map((card) => (
                  <td key={card.id} className="px-4 py-3 text-center">
                    {card.studentCapLabel}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground mt-4 text-sm leading-relaxed">
          During the free pilot every feature is switched on, so your department can judge the full
          product before choosing a tier. Questions about which plan fits? See the{' '}
          <Link href="/help" className="underline">
            help centre
          </Link>{' '}
          or{' '}
          <Link href="/request-access" className="underline">
            request the pilot
          </Link>{' '}
          and tell us your college size.
        </p>
      </section>
    </PublicShell>
  )
}
