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
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-primary text-xs font-semibold tracking-widest uppercase">Pricing</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
          One flat yearly fee per college.
        </h1>
        <p className="text-muted-foreground mt-3 text-base leading-relaxed">
          Students never pay, and the price does not rise with every admission — each plan covers
          your whole college up to its student limit. Start with a{' '}
          <strong className="text-foreground">free pilot: one department, one term</strong>, then
          pick the plan that fits.
        </p>
      </div>

      <div className="mt-12 grid gap-4 lg:grid-cols-3">
        {cards.map((card, index) => (
          <section
            key={card.id}
            aria-label={`${card.name} plan`}
            className={cn(
              'border-border/60 bg-card rounded-2xl border p-6',
              card.id === 'PLUS' && 'border-primary/40 shadow-primary/5 shadow-lg',
            )}
          >
            <h2 className="text-lg font-semibold tracking-tight">{card.name}</h2>
            <p className="mt-3">
              <span className="text-4xl font-semibold tracking-tight">{card.priceLabel}</span>
            </p>
            <p className="text-muted-foreground mt-1 text-sm">
              {card.periodLabel} · {card.studentCapLabel}
            </p>
            <p className="mt-5 text-sm font-medium">
              {index === 0 ? 'Includes' : `Everything in ${cards[index - 1].name}, plus`}
            </p>
            <ul className="mt-2 space-y-2 text-sm">
              {card.includedFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <Check className="text-primary mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/request-access"
              className={cn(
                'mt-6 inline-flex w-full items-center justify-center rounded-lg px-4 py-2 text-sm font-medium transition-colors',
                card.id === 'PLUS'
                  ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                  : 'border-border hover:bg-muted border',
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

      <section aria-label="Feature comparison" className="mx-auto mt-16 max-w-3xl">
        <h2 className="text-2xl font-semibold tracking-tight">Compare plans</h2>
        <div className="border-border/60 mt-6 overflow-x-auto rounded-2xl border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-muted/40 border-b">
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
              <tr className="bg-muted/20">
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
