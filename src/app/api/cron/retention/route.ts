import { NextResponse } from 'next/server'

import { captureException } from '@/lib/monitoring'

import { runRetention } from '@/lib/retention'

// GET/POST /api/cron/retention — daily retention purge (Phase 4,
// D3). Same auth pattern as the digest cron: Vercel Cron sends
// `Authorization: Bearer <CRON_SECRET>` (vercel.json, 03:00 UTC =
// 08:30 IST). Fail closed: no CRON_SECRET → 503, wrong secret →
// 401. Idempotent; returns per-table purge counts.

async function handle(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Cron is not configured.' }, { status: 503 })
  }
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  try {
    const summary = await runRetention()
    return NextResponse.json({ ok: true, ...summary })
  } catch (error) {
    console.error('Retention cron failed:', error)
    captureException(error, 'retention cron')
    return NextResponse.json({ error: 'Retention run failed.' }, { status: 500 })
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  return handle(request)
}

export async function POST(request: Request): Promise<NextResponse> {
  return handle(request)
}
