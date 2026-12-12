import { NextResponse } from 'next/server'

import { checkHealth } from '@/lib/health'
import { prisma } from '@/lib/prisma'

// GET /api/health — public uptime probe (Phase 4, D4). No auth, no
// secrets, no tenant data: just "app up + database answers".
// 200 when healthy, 503 when the DB ping fails/times out, so any
// monitor (GitHub Actions cron in docs/operations.md, UptimeRobot
// free tier, etc.) can alert on status code alone.
export const dynamic = 'force-dynamic'

export async function GET(): Promise<NextResponse> {
  const report = await checkHealth({
    ping: () => prisma.$queryRaw`SELECT 1`,
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
  })
  return NextResponse.json(report, {
    status: report.ok ? 200 : 503,
    headers: { 'cache-control': 'no-store' },
  })
}
