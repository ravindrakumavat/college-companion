'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import {
  Bell,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  Search,
  Sparkles,
} from 'lucide-react'

import { cn } from '@/lib/utils'

/**
 * Stylised, non-interactive preview of the in-app dashboard.
 * Pure markup — no live data — so it renders fast on the marketing page.
 */
export function DashboardPreview() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="relative"
    >
      <div className="bg-card relative overflow-hidden rounded-2xl border shadow-none">
        {/* Window chrome */}
        <div className="border-border/60 flex items-center gap-2 border-b px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
          <span className="bg-primary/80 h-2.5 w-2.5 rounded-full" />
          <span className="text-muted-foreground ml-3 hidden font-mono text-xs sm:inline">
            collegecompanion.app/dashboard
          </span>
        </div>

        <div className="grid grid-cols-12">
          {/* Sidebar */}
          <aside className="border-border/60 hidden border-r p-4 lg:col-span-3 lg:block xl:col-span-2">
            <div className="flex items-center gap-2 px-1 pb-3">
              <span className="bg-primary text-primary-foreground flex h-7 w-7 items-center justify-center rounded-lg">
                <GraduationCap className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold tracking-tight">Companion</span>
            </div>
            <ul className="space-y-0.5 text-xs">
              {[
                { label: 'Dashboard', icon: LayoutDashboard, active: true },
                { label: 'Attendance', icon: CalendarCheck },
                { label: 'Assignments', icon: ClipboardList, badge: '3' },
                { label: 'Notes', icon: Sparkles },
                { label: 'Notifications', icon: Bell, badge: '5' },
              ].map((it) => (
                <li
                  key={it.label}
                  className={cn(
                    'flex items-center gap-2 rounded-md px-2 py-1.5',
                    it.active ? 'bg-primary/10 text-primary' : 'text-muted-foreground',
                  )}
                >
                  <it.icon className="h-3.5 w-3.5" />
                  <span className="flex-1">{it.label}</span>
                  {it.badge ? (
                    <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-[9px] font-semibold">
                      {it.badge}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </aside>

          {/* Main */}
          <div className="col-span-12 p-5 lg:col-span-9 xl:col-span-10">
            {/* Topbar */}
            <div className="flex items-center justify-between gap-3 pb-5">
              <div className="bg-muted/60 flex items-center gap-2 rounded-lg px-3 py-2 text-xs">
                <Search className="text-muted-foreground h-3.5 w-3.5" />
                <span className="text-muted-foreground">Search subjects, assignments…</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="bg-muted/60 flex h-7 w-7 items-center justify-center rounded-lg">
                  <Bell className="h-3.5 w-3.5" />
                </span>
                <span className="bg-primary text-primary-foreground flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-semibold">
                  AM
                </span>
              </div>
            </div>

            {/* Stat cards */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                {
                  label: 'Attendance',
                  value: '83%',
                  tint: 'tint-camel',
                  delta: '+3%',
                },
                {
                  label: 'GPA',
                  value: '8.74',
                  tint: 'tint-stone',
                  delta: '+0.18',
                },
                {
                  label: 'Pending',
                  value: '3',
                  tint: 'tint-amber',
                  delta: '1 overdue',
                },
                {
                  label: 'Days to exam',
                  value: '4',
                  tint: 'tint-rose',
                  delta: 'Sys. Prog.',
                },
              ].map((s) => (
                <div
                  key={s.label}
                  className="bg-card relative overflow-hidden rounded-xl border p-3"
                >
                  <p className="text-muted-foreground relative text-[10px] font-medium tracking-wide uppercase">
                    {s.label}
                  </p>
                  <p
                    className={cn(
                      'font-display relative mt-1 text-2xl font-semibold tracking-wide',
                      s.tint,
                      'bg-transparent',
                    )}
                  >
                    {s.value}
                  </p>
                  <p className="text-muted-foreground relative mt-1 text-[10px]">{s.delta}</p>
                </div>
              ))}
            </div>

            {/* Two-column lower row */}
            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
              {/* Performance chart placeholder */}
              <div className="bg-card col-span-1 rounded-xl border p-4 lg:col-span-2">
                <div className="flex items-center justify-between text-xs">
                  <p className="font-semibold">Performance overview</p>
                  <span className="text-muted-foreground">Last 8 weeks</span>
                </div>
                <svg viewBox="0 0 320 110" className="mt-3 h-24 w-full">
                  <defs>
                    <linearGradient id="dpGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0,80 L40,72 L80,76 L120,60 L160,50 L200,55 L240,40 L280,32 L320,28 L320,110 L0,110 Z"
                    fill="url(#dpGrad)"
                  />
                  <path
                    d="M0,80 L40,72 L80,76 L120,60 L160,50 L200,55 L240,40 L280,32 L320,28"
                    className="stroke-primary"
                    strokeWidth="2.2"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M0,90 L40,86 L80,82 L120,78 L160,72 L200,66 L240,62 L280,56 L320,50"
                    className="stroke-muted-foreground"
                    strokeWidth="2"
                    strokeDasharray="3 3"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              {/* Today list */}
              <div className="bg-card rounded-xl border p-4">
                <p className="text-xs font-semibold">Today’s tasks</p>
                <ul className="mt-3 space-y-2 text-xs">
                  {[
                    { t: 'Submit AES-128 report', due: 'Today', tone: 'rose' },
                    { t: 'Revise CFS notes', due: 'Today', tone: 'amber' },
                    { t: 'Pay sem fee instalment', due: 'Tomorrow', tone: 'rose' },
                  ].map((task) => (
                    <li key={task.t} className="flex items-start gap-2">
                      <ClipboardCheck className="text-primary mt-0.5 h-3.5 w-3.5" />
                      <div className="flex-1">
                        <p className="font-medium">{task.t}</p>
                        <p className="text-muted-foreground">{task.due}</p>
                      </div>
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[9px] font-semibold capitalize',
                          task.tone === 'rose' && 'tint-rose',
                          task.tone === 'amber' && 'tint-amber',
                        )}
                      >
                        {task.tone === 'rose' ? 'high' : 'med'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="text-muted-foreground mt-3 text-center text-xs">
        Sample dashboard — illustrative data
      </p>
    </motion.div>
  )
}
