import { NextResponse } from 'next/server'

import { captureException } from '@/lib/monitoring'

import { runDigestCron } from '@/lib/digest'

// GET/POST /api/cron/digest — daily digest + reminders (Phase 3, C2).
// Vercel Cron calls GET with `Authorization: Bearer <CRON_SECRET>`
// (vercel.json, 02:30 UTC = 08:00 IST). Fail closed: no CRON_SECRET
// configured → 503, wrong secret → 401. The run itself is
// idempotent-ish (delivery-log dedupe), so a retry sends nothing new.

async function handle(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Cron is not configured.' }, { status: 503 })
  }
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  try {
    const summary = await runDigestCron()
    return NextResponse.json({ ok: true, ...summary })
  } catch (error) {
    console.error('Digest cron failed:', error)
    captureException(error, 'digest cron')
    return NextResponse.json({ error: 'Digest run failed.' }, { status: 500 })
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  return handle(request)
}

export async function POST(request: Request): Promise<NextResponse> {
  return handle(request)
}
