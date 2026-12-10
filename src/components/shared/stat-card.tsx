'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Panel } from './panel'

type StatCardProps = {
  label: string
  value: string | number
  icon: LucideIcon
  trend?: { value: string; positive?: boolean }
  hint?: string
  delay?: number
  accent?: 'ink' | 'camel' | 'amber' | 'rose' | 'stone' | 'umber'
}

const accentMap: Record<NonNullable<StatCardProps['accent']>, string> = {
  ink: 'tint-ink',
  camel: 'tint-camel',
  amber: 'tint-amber',
  rose: 'tint-rose',
  stone: 'tint-stone',
  umber: 'tint-umber',
}

export function StatCard({
  label,
  value,
  icon: Icon,
  trend,
  hint,
  delay = 0,
  accent = 'camel',
}: StatCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      <Panel className="relative overflow-hidden p-5">
        <div className="relative flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              {label}
            </p>
            <p className="font-display text-4xl font-semibold tracking-wide sm:text-5xl">{value}</p>
            {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
          </div>
          <div className={cn('rounded-xl p-2.5', accentMap[accent])}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
        {trend ? (
          <div className="relative mt-4 flex items-center gap-1.5 text-xs font-medium">
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5',
                trend.positive ? 'tint-ink' : 'tint-rose',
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
      </Panel>
    </motion.div>
  )
}
