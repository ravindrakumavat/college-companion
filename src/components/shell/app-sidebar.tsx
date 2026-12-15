'use client'

import * as React from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { usePathname } from 'next/navigation'
import { GraduationCap } from 'lucide-react'

import { cn } from '@/lib/utils'
import { primaryNav, adminNav, facultyNav, hodNav, platformNav, secondaryNav } from '@/lib/nav'
import type { ShellData } from '@/lib/student-data'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

type AppSidebarProps = {
  shell: ShellData
  className?: string
  onNavigate?: () => void
}

export function AppSidebar({ shell, className, onNavigate }: AppSidebarProps) {
  const pathname = usePathname()
  // Platform super-admins see the platform nav; college admins get
  // the admin nav; HoD gets the faculty nav plus the read-only
  // Users/Structure/Timetable/Reports/Settings items; faculty get
  // the faculty nav; everyone else keeps the student nav. A user
  // holding both admin and faculty roles sees the admin nav — the
  // broader scope wins, and faculty pages stay reachable by URL.
  // An impersonated session is the target user's identity, so it
  // sees the target's nav, never the platform nav.
  const nav = shell.isPlatform
    ? platformNav
    : shell.isAdmin
      ? adminNav
      : shell.isHod
        ? hodNav
        : shell.isFaculty
          ? facultyNav
          : primaryNav
  const homeHref = shell.isPlatform
    ? '/platform'
    : shell.isAdmin
      ? '/admin'
      : shell.isFaculty || shell.isHod
        ? '/faculty'
        : '/dashboard'

  return (
    <aside
      className={cn(
        'bg-sidebar text-sidebar-foreground border-sidebar-border flex h-full w-64 shrink-0 flex-col border-r',
        className,
      )}
    >
      <Link
        href={homeHref}
        onClick={onNavigate}
        className="flex items-center gap-2.5 px-5 pt-5 pb-4"
      >
        {shell.collegeLogoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={shell.collegeLogoUrl}
            alt={`${shell.collegeName ?? 'College'} logo`}
            className="border-border h-9 w-9 shrink-0 rounded-xl border object-cover grayscale"
          />
        ) : (
          <span className="bg-foreground text-background flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
            <GraduationCap className="h-5 w-5" strokeWidth={2.4} />
          </span>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          {/* The college name comes from the College row (A5); a
          college-less viewer (super-admin) keeps the product name.
          min-w-0 + flex-1 lets truncate actually ellipsise inside
          the flex row instead of pushing past the sidebar edge. */}
          <p
            className="truncate text-[15px] font-semibold tracking-[-0.01em]"
            title={shell.collegeName ?? 'College Companion'}
          >
            {shell.collegeName ?? 'College Companion'}
          </p>
          <p className="text-muted-foreground truncate text-[11px]">
            {shell.collegeName ? shell.productName : 'Your campus, organised'}
          </p>
        </div>
      </Link>

      <div className="px-3">
        <div className="text-muted-foreground px-2 pt-3 pb-1.5 text-[11px] font-semibold tracking-[0.07em] uppercase">
          Workspace
        </div>
        <nav className="flex flex-col gap-0.5">
          {nav.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname?.startsWith(item.href + '/')
            const Icon = item.icon
            const badgeCount = item.badgeKey ? shell[item.badgeKey] : 0
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  'group/nav relative flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] transition-colors duration-150',
                  active
                    ? 'text-sidebar-accent-foreground font-semibold'
                    : 'text-sidebar-foreground/85 hover:text-sidebar-accent-foreground font-medium hover:bg-neutral-200 dark:hover:bg-neutral-800',
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    className="bg-sidebar-accent shadow-card absolute inset-0 rounded-[10px] dark:bg-neutral-800"
                    transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.9 }}
                  />
                ) : null}
                <Icon
                  className={cn(
                    'relative z-10 h-[18px] w-[18px] shrink-0',
                    active
                      ? 'text-foreground'
                      : 'text-muted-foreground group-hover/nav:text-foreground',
                  )}
                />
                <span className="relative z-10 flex-1 truncate">{item.title}</span>
                {badgeCount > 0 ? (
                  <span
                    className={cn(
                      'relative z-10 rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                      'bg-primary text-primary-foreground',
                    )}
                  >
                    {badgeCount}
                  </span>
                ) : null}
              </Link>
            )
          })}
        </nav>

        <div className="text-muted-foreground px-2 pt-5 pb-1.5 text-[11px] font-semibold tracking-[0.07em] uppercase">
          Account
        </div>
        <nav className="flex flex-col gap-0.5">
          {secondaryNav.map((item) => {
            const active = pathname === item.href
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  'relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'text-sidebar-accent-foreground font-semibold'
                    : 'text-sidebar-foreground/85 hover:text-sidebar-accent-foreground font-medium hover:bg-neutral-200 dark:hover:bg-neutral-800',
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    className="bg-sidebar-accent shadow-card absolute inset-0 rounded-[10px] dark:bg-neutral-800"
                    transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.9 }}
                  />
                ) : null}
                <Icon
                  className={cn(
                    'relative z-10 h-4 w-4',
                    active ? 'text-foreground' : 'text-muted-foreground',
                  )}
                />
                <span className="relative z-10">{item.title}</span>
              </Link>
            )
          })}
        </nav>
      </div>

      <div className="mt-auto p-3">
        <Link
          href="/profile"
          onClick={onNavigate}
          className="border-border bg-card block rounded-2xl border p-4 transition-colors duration-150 hover:border-neutral-300 dark:hover:border-neutral-600"
        >
          <div className="flex items-center gap-3">
            <Avatar className="h-10 w-10 shrink-0">
              <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">
                {shell.initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-semibold">{shell.name}</p>
              <p className="text-muted-foreground truncate text-xs">{shell.cardLine1}</p>
            </div>
          </div>
          <div className="text-muted-foreground mt-3 flex items-center justify-between gap-3 text-[11px] whitespace-nowrap">
            <span className="min-w-0 truncate">{shell.cardLine2}</span>
            {shell.rank !== null ? (
              <span className="text-foreground shrink-0 font-semibold">Rank #{shell.rank}</span>
            ) : null}
          </div>
        </Link>
      </div>
    </aside>
  )
}
