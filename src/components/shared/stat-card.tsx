'use client'

import * as React from 'react'
import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'

import { cn } from '@/lib/utils'
import { GlassCard } from './glass-card'
import { AnimatedNumber } from './motion'

type StatCardProps = {
  label: string
  value: string | number
  // A rendered element, not a component type: a server component cannot
  // pass a component (a function) as a prop to this client component —
  // React Flight rejects it at serialization time and the whole page
  // crashes (this is what took down /admin in A1). Elements serialize
  // fine, so every caller passes <Icon className="h-5 w-5" />.
  icon: ReactNode
  trend?: { value: string; positive?: boolean }
  hint?: string
  delay?: number
  // Accepted for caller compatibility; the solid monochrome theme
  // renders every stat card identically (white card, neutral chip).
  accent?: 'blue' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'ink'
}

export function StatCard({ label, value, icon, trend, hint, delay = 0 }: StatCardProps) {
  return (
    <div className="animate-rise h-full" style={{ animationDelay: `${delay * 1000}ms` }}>
      <GlassCard className="h-full p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-[11px] font-semibold tracking-[0.07em] uppercase">
              {label}
            </p>
            <p className="text-[28px] leading-none font-semibold tracking-[-0.03em] sm:text-[34px]">
              <AnimatedNumber value={value} />
            </p>
            {hint ? <p className="text-muted-foreground text-[13px]">{hint}</p> : null}
          </div>
          <div className="border-border text-foreground hidden h-11 w-11 items-center justify-center rounded-full border min-[400px]:flex">
            {icon}
          </div>
        </div>
        {trend ? (
          <div className="mt-4 flex items-center gap-1.5 text-xs font-medium">
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5',
                trend.positive
                  ? 'bg-foreground text-background'
                  : 'border-border text-foreground border',
              )}
            >
              {trend.positive ? (
                <ArrowUpRight className="h-3 w-3" />
              ) : (
                <ArrowDownRight className="h-3 w-3" />
              )}
              {trend.value}
            </span>
          </div>
        ) : null}
      </GlassCard>
    </div>
  )
}
