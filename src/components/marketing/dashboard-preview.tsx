'use client'

import * as React from 'react'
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
import { SITE_HOST } from '@/lib/site'
import { AnimatedNumber, RevealInView } from '@/components/shared/motion'

/**
 * Stylised, non-interactive preview of the in-app dashboard in the
 * Sentinel theme. Pure markup with sample data; counters count up
 * and the chart draws when scrolled into view (once).
 */
export function DashboardPreview() {
  return (
    <RevealInView className="relative">
      <div className="border-border bg-card relative overflow-hidden rounded-3xl border shadow-[0_12px_40px_rgba(0,0,0,0.06)]">
        {/* Window chrome */}
        <div className="border-border flex items-center gap-2 border-b px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
          <span className="text-muted-foreground ml-3 hidden font-mono text-xs sm:inline">
            {SITE_HOST}/dashboard
          </span>
        </div>

        <div className="grid grid-cols-12">
          {/* Sidebar */}
          <aside className="border-border hidden border-r p-4 lg:col-span-3 lg:block xl:col-span-2">
            <div className="flex items-center gap-2 px-1 pb-3">
              <span className="bg-primary text-primary-foreground flex h-7 w-7 items-center justify-center rounded-lg">
                <GraduationCap className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold tracking-tight">Companion</span>
            </div>
            <p className="text-muted-foreground px-2 pt-2 pb-1 text-[9px] font-bold tracking-[0.12em] uppercase">
              Operations
            </p>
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
                    'flex items-center gap-2 rounded-lg px-2 py-1.5',
                    it.active
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
                      : 'text-muted-foreground',
                  )}
                >
                  <it.icon className="h-3.5 w-3.5" />
                  <span className="flex-1">{it.label}</span>
                  {it.badge ? (
                    <span className="bg-muted text-muted-foreground rounded-full px-1.5 text-[9px] font-semibold">
                      {it.badge}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </aside>

          {/* Main */}
          <div className="bg-background/60 col-span-12 p-5 lg:col-span-9 xl:col-span-10">
            <div className="flex items-center justify-between gap-3 pb-5">
              <div>
                <p className="text-base font-semibold tracking-tight">College Insights</p>
                <p className="text-muted-foreground text-xs">
                  Live signals across your college, updated today
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="bg-muted/60 hidden items-center gap-2 rounded-lg px-3 py-2 text-xs sm:flex">
                  <Search className="text-muted-foreground h-3.5 w-3.5" />
                  <span className="text-muted-foreground">Search…</span>
                </div>
                <span className="bg-card border-border flex h-7 w-7 items-center justify-center rounded-lg border">
                  <Bell className="h-3.5 w-3.5" />
                </span>
                <span className="bg-primary text-primary-foreground flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-semibold">
                  AM
                </span>
              </div>
            </div>

            {/* Pastel stat cards */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                {
                  label: 'Attendance',
                  value: '92%',
                  tint: 'from-emerald-100/90 to-card dark:from-emerald-400/10',
                  delta: 'Marked this week',
                },
                {
                  label: 'At-risk students',
                  value: '24',
                  tint: 'from-rose-100/90 to-card dark:from-rose-400/10',
                  delta: 'Below 75%',
                },
                {
                  label: 'Complaints open',
                  value: '12',
                  tint: 'from-amber-100/90 to-card dark:from-amber-400/10',
                  delta: '3 past target',
                },
                {
                  label: 'Lectures',
                  value: '209',
                  tint: 'from-sky-100/90 to-card dark:from-sky-400/10',
                  delta: 'This term',
                },
              ].map((s, i) => (
                <div
                  key={s.label}
                  className={cn(
                    'animate-rise border-border relative overflow-hidden rounded-2xl border bg-gradient-to-b p-3.5',
                    s.tint,
                  )}
                  style={{ animationDelay: `${i * 100}ms` }}
                >
                  <p className="text-muted-foreground text-[9px] font-bold tracking-[0.12em] uppercase">
                    {s.label}
                  </p>
                  <p className="mt-1 text-[26px] leading-none font-bold tracking-tight">
                    <AnimatedNumber value={s.value} />
                  </p>
                  <p className="text-muted-foreground mt-1.5 text-[10px]">{s.delta}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
              <div className="border-border bg-card col-span-1 rounded-2xl border p-4 lg:col-span-2">
                <div className="flex items-center justify-between text-xs">
                  <p className="font-semibold">Attendance overview</p>
                  <span className="text-muted-foreground">Last 8 weeks</span>
                </div>
                <svg viewBox="0 0 320 110" className="mt-3 h-24 w-full" aria-hidden="true">
                  <defs>
                    <linearGradient id="dpGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="oklch(0.68 0.13 235)" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="oklch(0.68 0.13 235)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0,80 C40,60 80,84 120,58 S200,34 240,44 S300,26 320,30 L320,110 L0,110 Z"
                    fill="url(#dpGrad)"
                    className="animate-fade-in"
                  />
                  <path
                    d="M0,80 C40,60 80,84 120,58 S200,34 240,44 S300,26 320,30"
                    className="stroke-[#0ea5e9]"
                    strokeWidth="2.5"
                    fill="none"
                    strokeLinecap="round"
                    pathLength={1}
                    strokeDasharray={1}
                    strokeDashoffset={1}
                    style={{
                      animation: 'cc-line-draw 1.5s 0.25s cubic-bezier(0.22,1,0.36,1) forwards',
                    }}
                  />
                </svg>
              </div>

              <div className="border-border bg-card rounded-2xl border p-4">
                <p className="text-xs font-semibold">Today</p>
                <ul className="mt-3 space-y-2.5 text-xs">
                  {[
                    { t: 'CSC601 · Machine Learning', due: '9:00 AM', tone: 'mint' },
                    { t: 'CSL601 Lab', due: '11:00 AM', tone: 'amber' },
                    { t: 'CSC602 · Compiler Design', due: '2:00 PM', tone: 'rose' },
                  ].map((task, i) => (
                    <li
                      key={task.t}
                      className="animate-rise flex items-start gap-2"
                      style={{ animationDelay: `${150 + i * 100}ms` }}
                    >
                      <ClipboardCheck className="text-muted-foreground mt-0.5 h-3.5 w-3.5" />
                      <div className="flex-1">
                        <p className="font-medium">{task.t}</p>
                        <p className="text-muted-foreground">{task.due}</p>
                      </div>
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[9px] font-semibold',
                          task.tone === 'rose' &&
                            'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
                          task.tone === 'amber' &&
                            'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
                          task.tone === 'mint' &&
                            'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
                        )}
                      >
                        {task.tone === 'mint' ? 'done' : task.tone === 'amber' ? 'next' : 'later'}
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
    </RevealInView>
  )
}
