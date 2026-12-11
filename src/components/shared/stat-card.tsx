'use client'

import * as React from 'react'
import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'

import { cn } from '@/lib/utils'
import { GlassCard } from './glass-card'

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

const accentMap: Record<NonNullable<StatCardProps['accent']>, string> = {
  blue: 'from-blue-500/20 to-blue-500/0 text-blue-600 dark:text-blue-400',
  cyan: 'from-cyan-500/20 to-cyan-500/0 text-cyan-600 dark:text-cyan-400',
  emerald: 'from-emerald-500/20 to-emerald-500/0 text-emerald-600 dark:text-emerald-400',
  amber: 'from-amber-500/20 to-amber-500/0 text-amber-600 dark:text-amber-400',
  rose: 'from-rose-500/20 to-rose-500/0 text-rose-600 dark:text-rose-400',
  violet: 'from-violet-500/20 to-violet-500/0 text-violet-600 dark:text-violet-400',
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
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      <GlassCard className="relative overflow-hidden p-5">
        <div
          className={cn(
            'pointer-events-none absolute -top-12 -right-12 h-32 w-32 rounded-full bg-gradient-to-br opacity-70 blur-2xl',
            accentMap[accent],
          )}
        />
        <div className="relative flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              {label}
            </p>
            <p className="text-2xl font-semibold tracking-tight sm:text-3xl">{value}</p>
            {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
          </div>
          <div
            className={cn('rounded-xl p-2.5 ring-1', 'bg-primary/10 text-primary ring-primary/15')}
          >
            {icon}
          </div>
        </div>
        {trend ? (
          <div className="relative mt-4 flex items-center gap-1.5 text-xs font-medium">
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5',
                trend.positive
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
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
    </motion.div>
  )
}
