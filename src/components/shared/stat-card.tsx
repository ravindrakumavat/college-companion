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
  accent?: 'blue' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'violet'
}

/**
 * Sentinel pastel tints: a soft wash at the top of the card fading
 * into the card surface, with a matching icon chip. Text stays ink
 * on white, so contrast holds in both themes.
 */
const accentMap: Record<NonNullable<StatCardProps['accent']>, { tint: string; chip: string }> = {
  blue: {
    tint: 'from-sky-100/80 dark:from-sky-400/10',
    chip: 'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
  },
  cyan: {
    tint: 'from-cyan-100/80 dark:from-cyan-400/10',
    chip: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300',
  },
  emerald: {
    tint: 'from-emerald-100/80 dark:from-emerald-400/10',
    chip: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  },
  amber: {
    tint: 'from-amber-100/90 dark:from-amber-400/10',
    chip: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  },
  rose: {
    tint: 'from-rose-100/80 dark:from-rose-400/10',
    chip: 'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
  },
  violet: {
    tint: 'from-violet-100/80 dark:from-violet-400/10',
    chip: 'bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  },
}

export function StatCard({
  label,
  value,
  icon,
  trend,
  hint,
  delay = 0,
  accent = 'blue',
}: StatCardProps) {
  return (
    <div className="animate-rise h-full" style={{ animationDelay: `${delay * 1000}ms` }}>
      <GlassCard
        className={cn('to-card h-full bg-gradient-to-b p-4 sm:p-5', accentMap[accent].tint)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-[10px] font-bold tracking-[0.12em] uppercase">
              {label}
            </p>
            <p className="text-[22px] leading-none font-bold tracking-tight sm:text-[28px]">
              <AnimatedNumber value={value} />
            </p>
            {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
          </div>
          <div className={cn('hidden rounded-xl p-2.5 min-[400px]:block', accentMap[accent].chip)}>
            {icon}
          </div>
        </div>
        {trend ? (
          <div className="mt-4 flex items-center gap-1.5 text-xs font-medium">
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5',
                trend.positive
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
              )}
            >
              {trend.positive ? (
                <ArrowUpRight className="h-3 w-3" />
              ) : (
                <ArrowDownRight className="h-3 w-3" />
              )}
              {trend.value}
            </span>
            <span className="text-muted-foreground">vs last fortnight</span>
          </div>
        ) : null}
      </GlassCard>
    </div>
  )
}
