'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, Sparkles, X } from 'lucide-react'
import { motion } from 'framer-motion'

import { cn } from '@/lib/utils'
import { primaryNav, adminNav, facultyNav, hodNav, platformNav } from '@/lib/nav'
import type { ShellData } from '@/lib/student-data'
import { AppSidebar } from './app-sidebar'
import { useCompanion } from './companion-provider'

/**
 * Mobile bottom tab bar (<768px): the first three role nav items,
 * Companion, and More (full drawer). Desktop sidebar is never
 * squeezed onto a phone. 44px+ touch targets, safe-area inset
 * padding for the installed PWA.
 */
export function MobileTabBar({ shell }: { shell: ShellData }) {
  const pathname = usePathname()
  const companion = useCompanion()
  const [drawerOpen, setDrawerOpen] = React.useState(false)

  const nav = shell.isPlatform
    ? platformNav
    : shell.isAdmin
      ? adminNav
      : shell.isHod
        ? hodNav
        : shell.isFaculty
          ? facultyNav
          : primaryNav
  const tabs = nav.slice(0, 3)

  const tabClass = (active: boolean) =>
    cn(
      'flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5',
      'text-[10px] font-medium transition-[color,background-color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] active:bg-muted',
      active ? 'text-foreground' : 'text-muted-foreground',
    )

  return (
    <>
      <nav
        aria-label="Primary"
        className="border-border bg-card fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="mx-auto flex max-w-md items-stretch gap-1 px-2 pt-1.5 pb-1">
          {tabs.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname?.startsWith(item.href + '/')
            const Icon = item.icon
            const badgeCount = item.badgeKey ? shell[item.badgeKey] : 0
            return (
              <Link key={item.href} href={item.href} className={tabClass(active)}>
                <span className="relative">
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 2} />
                  {badgeCount > 0 ? (
                    <span className="bg-foreground text-background absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold">
                      {badgeCount}
                    </span>
                  ) : null}
                </span>
                <span className="max-w-full truncate">
                  {item.title === 'Dashboard' ? 'Home' : item.title}
                </span>
                {active ? (
                  <motion.span
                    layoutId="tab-active-dot"
                    aria-hidden
                    className="bg-foreground h-1 w-1 rounded-full"
                    transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.9 }}
                  />
                ) : (
                  <span aria-hidden className="h-1 w-1 rounded-full opacity-0" />
                )}
              </Link>
            )
          })}
          <button type="button" onClick={() => companion.setOpen(true)} className={tabClass(false)}>
            <Sparkles className="h-5 w-5" />
            <span>Companion</span>
            <span aria-hidden className="h-1 w-1 rounded-full opacity-0" />
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="More navigation"
            className={tabClass(false)}
          >
            <Menu className="h-5 w-5" />
            <span>More</span>
            <span aria-hidden className="h-1 w-1 rounded-full opacity-0" />
          </button>
        </div>
      </nav>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="animate-fade-in absolute inset-0 bg-black/50"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="animate-drawer-in bg-sidebar absolute inset-y-0 left-0 flex w-[min(18rem,85vw)] flex-col">
            <button
              onClick={() => setDrawerOpen(false)}
              className="hover:bg-muted absolute top-3 right-3 z-10 flex h-11 w-11 items-center justify-center rounded-lg"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            <AppSidebar shell={shell} className="w-full" onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      ) : null}
    </>
  )
}
