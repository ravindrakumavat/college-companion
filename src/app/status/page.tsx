import type { Metadata } from 'next'
import Link from 'next/link'
import { CheckCircle2, XCircle } from 'lucide-react'

import { checkHealth } from '@/lib/health'
import { prisma } from '@/lib/prisma'
import { PublicFooterLinks, PublicLogo } from '@/components/marketing/public-shell'

// Public status page (Phase 4, D4). Server-rendered from the same
// health check as /api/health, so what a college IT head sees here
// is exactly what the uptime monitor sees. Honest by construction:
// live check only, no invented uptime percentages or history —
// historical uptime arrives with a real monitor (docs/operations.md).

export const metadata: Metadata = {
  title: 'Status — College Companion',
  description: 'Live service status for College Companion.',
}

export const dynamic = 'force-dynamic'

export default async function StatusPage() {
  const report = await checkHealth({
    ping: () => prisma.$queryRaw`SELECT 1`,
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
  })
  const checkedAt = new Date(report.timestamp).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'medium',
  })

  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl flex-1 px-4 py-16 sm:px-6">
      <PublicLogo />
      <h1 className="mt-8 text-3xl font-bold tracking-tight">Service status</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Live check, run when you loaded this page — not a cached badge.
      </p>

      <div className="bg-card mt-8 rounded-2xl border p-6">
        <div className="flex items-center gap-3">
          {report.ok ? (
            <CheckCircle2 className="h-8 w-8 text-emerald-600" aria-hidden />
          ) : (
            <XCircle className="text-destructive h-8 w-8" aria-hidden />
          )}
          <div>
            <p className="text-lg font-semibold">
              {report.ok ? 'All systems operational' : 'Service disruption'}
            </p>
            <p className="text-muted-foreground text-sm">
              {report.ok
                ? 'The app and its database are answering normally.'
                : 'The app cannot reach its database right now. We are on it — please retry in a few minutes.'}
            </p>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Database</dt>
            <dd className="font-medium">{report.db === 'up' ? 'Connected' : 'Unreachable'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Checked</dt>
            <dd className="font-medium">{checkedAt} IST</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Version</dt>
            <dd className="font-mono font-medium">{report.commit ?? '—'}</dd>
          </div>
        </dl>
      </div>

      <p className="text-muted-foreground mt-6 text-sm">
        Machine-readable version for monitors:{' '}
        <Link href="/api/health" className="text-foreground underline underline-offset-4">
          /api/health
        </Link>
        . Something looks wrong that this page does not show? Contact your college admin, or use the
        support email on the{' '}
        <Link href="/privacy" className="text-foreground underline underline-offset-4">
          privacy page
        </Link>
        .
      </p>
      <PublicFooterLinks className="text-muted-foreground mt-8 border-t pt-6 text-sm" />
    </main>
  )
}
