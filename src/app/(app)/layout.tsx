import * as React from 'react'

import { headers } from 'next/headers'

import { AppSidebar } from '@/components/shell/app-sidebar'
import { Topbar } from '@/components/shell/topbar'
import { ImpersonationBanner } from '@/components/shell/impersonation-banner'
import { SubscriptionBanner } from '@/components/shell/subscription-banner'
import { getSubscriptionState } from '@/lib/subscription'
import { CompanionProvider } from '@/components/shell/companion-provider'
import { TwoFactorGate } from '@/components/shell/two-factor-gate'
import { enforceTwoFactor, requireAuth, requiresTwoFactor } from '@/lib/auth-server'
import { getNotificationsData, getShellData } from '@/lib/student-data'
import { getCompanionStatus } from '@/lib/ai/companion'
import { initialsOf } from '@/lib/utils'

// Server-side auth guard (Phase 1). The proxy redirects unauthenticated
// users before this runs; this is the second layer — no app page renders
// without a database-verified session.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAuth()
  // Staff and admin roles must enable 2FA; students may opt in.
  // Enforced server-side here (redirect), not just by the client-side
  // gate below — a router.replace is bypassable. The gate stays as a
  // fallback for requests that somehow arrive without the pathname
  // header the proxy sets.
  enforceTwoFactor(ctx, (await headers()).get('x-pathname'))

  // Shell data is real: the sidebar card and nav badges come from the
  // database, and the notification bell shows the latest notifications.
  const [shell, notifications, companionStatus, subscription] = await Promise.all([
    getShellData(ctx),
    getNotificationsData(ctx, { page: 1 }),
    // Fail-soft by design (see getCompanionStatus): the sheet shows
    // an honest unavailable state instead of breaking the shell.
    getCompanionStatus(ctx),
    // Fail-soft like companion status: a billing read must never
    // break the shell (e.g. deploy before the E1 migration).
    getSubscriptionState(ctx.collegeId).catch(() => null),
  ])

  return (
    <CompanionProvider
      status={{
        available: companionStatus.available,
        message: companionStatus.message,
        remainingToday: companionStatus.remainingToday,
        dailyLimit: companionStatus.dailyLimit,
      }}
      firstName={ctx.user.name.split(' ')[0] ?? ctx.user.name}
      initials={initialsOf(ctx.user.name)}
    >
      <TwoFactorGate needsSetup={requiresTwoFactor(ctx)} />
      {/* Impersonation banner (S1): rendered server-side from the
      session, above everything else, while the browser holds an
      impersonation session. Never a client flag. */}
      {subscription &&
      (subscription.status === 'PAST_DUE' ||
        subscription.status === 'LAPSED' ||
        subscription.status === 'CANCELLED') ? (
        <SubscriptionBanner
          status={subscription.status}
          isAdmin={ctx.roles.includes('COLLEGE_ADMIN')}
        />
      ) : null}
      {ctx.impersonation ? (
        <ImpersonationBanner
          impersonation={ctx.impersonation}
          targetName={ctx.user.name}
          targetRoles={ctx.roles}
        />
      ) : null}
      {/* The college's primary colour (A5) is applied as a CSS
      variable on the shell wrapper, so every accent element that
      already uses the primary token picks it up. It does not retheme
      the whole app: the variable overrides --primary (and its sidebar
      twin) for descendants only, and the theme default applies when
      no colour is set. */}
      <div
        className="relative flex min-h-screen w-full"
        style={
          shell.primaryColor
            ? ({
                '--primary': shell.primaryColor,
                '--sidebar-primary': shell.primaryColor,
              } as React.CSSProperties)
            : undefined
        }
      >
        {/* Ambient backdrop tint */}
        <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="absolute -top-40 -left-40 h-[420px] w-[420px] rounded-full bg-blue-500/10 blur-3xl" />
          <div className="absolute -right-40 -bottom-40 h-[480px] w-[480px] rounded-full bg-cyan-500/10 blur-3xl" />
        </div>

        <AppSidebar shell={shell} className="sticky top-0 hidden h-screen lg:flex" />

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar shell={shell} notifications={notifications} />
          <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div className="mx-auto w-full max-w-7xl">{children}</div>
          </main>
        </div>
      </div>
    </CompanionProvider>
  )
}
