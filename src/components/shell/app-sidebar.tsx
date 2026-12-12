'use client'

import * as React from 'react'
import Link from 'next/link'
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
            className="border-border h-9 w-9 shrink-0 rounded-xl border object-cover"
          />
        ) : (
          <span className="bg-primary text-primary-foreground flex h-9 w-9 items-center justify-center rounded-xl shadow-sm shadow-blue-500/20">
            <GraduationCap className="h-5 w-5" strokeWidth={2.4} />
          </span>
        )}
        <div className="leading-tight">
          {/* The college name comes from the College row (A5); a
          college-less viewer (super-admin) keeps the product name. */}
          <p className="truncate text-sm font-semibold tracking-tight">
            {shell.collegeName ?? 'College Companion'}
          </p>
          <p className="text-muted-foreground truncate text-[11px]">
            {shell.collegeName ? shell.productName : 'Your campus, organised'}
          </p>
        </div>
      </Link>

      <div className="px-3">
        <div className="text-muted-foreground px-2 pt-3 pb-1.5 text-[10px] font-semibold tracking-widest uppercase">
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
                  'group/nav relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                )}
              >
                {active ? (
                  <span className="bg-primary absolute top-1/2 -left-3 h-5 w-1 -translate-y-1/2 rounded-r-full" />
                ) : null}
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0',
                    active
                      ? 'text-primary'
                      : 'text-muted-foreground group-hover/nav:text-foreground',
                  )}
                />
                <span className="flex-1 truncate">{item.title}</span>
                {badgeCount > 0 ? (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {badgeCount}
                  </span>
                ) : null}
              </Link>
            )
          })}
        </nav>

        <div className="text-muted-foreground px-2 pt-5 pb-1.5 text-[10px] font-semibold tracking-widest uppercase">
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
                  'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                )}
              >
                <Icon
                  className={cn('h-4 w-4', active ? 'text-primary' : 'text-muted-foreground')}
                />
                <span>{item.title}</span>
              </Link>
            )
          })}
        </nav>
      </div>

      <div className="mt-auto p-3">
        <Link
          href="/profile"
          onClick={onNavigate}
          className="from-primary/10 via-primary/5 border-border/60 hover:border-primary/30 relative block overflow-hidden rounded-xl border bg-gradient-to-br to-transparent p-4 transition-colors"
        >
          <div className="absolute -top-8 -right-8 h-24 w-24 rounded-full bg-blue-500/15 blur-2xl" />
          <div className="relative flex items-center gap-3">
            <Avatar className="h-10 w-10 ring-2 ring-white/40 dark:ring-white/10">
              <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">
                {shell.initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-semibold">{shell.name}</p>
              <p className="text-muted-foreground truncate text-xs">{shell.cardLine1}</p>
            </div>
          </div>
          <div className="text-muted-foreground mt-3 flex items-center justify-between text-[11px]">
            <span>{shell.cardLine2}</span>
            {shell.rank !== null ? (
              <span className="text-primary font-semibold">Rank #{shell.rank}</span>
            ) : null}
          </div>
        </Link>
      </div>
    </aside>
  )
}
