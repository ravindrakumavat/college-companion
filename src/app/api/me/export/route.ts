import { NextResponse } from 'next/server'

import { bestEffort } from '@/lib/action-result'
import { loadSession } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { buildOwnDataExport } from '@/lib/data-export'
import { prisma } from '@/lib/prisma'
import { exportAllowed } from '@/lib/privacy'

// GET /api/me/export — self-serve DPDP data export (Phase 4, D3).
// Own-data only (queries filter on the session user + college),
// released grades only, audited, and rate-limited to one download
// per user per 24h via the EXPORT DataRequest rows it creates.
// Blocked during impersonation: a support session must not exfiltrate
// the target's full record as a file.

export async function GET(): Promise<NextResponse> {
  const ctx = await loadSession()
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  if (ctx.impersonation) {
    return NextResponse.json(
      { error: 'Data export is not available during a support session.' },
      { status: 403 },
    )
  }

  const now = new Date()
  const last = await prisma.dataRequest.findFirst({
    where: { userId: ctx.user.id, type: 'EXPORT' },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  })
  if (!exportAllowed(last?.createdAt ?? null, now)) {
    return NextResponse.json(
      { error: 'You already exported your data in the last 24 hours. Try again tomorrow.' },
      { status: 429 },
    )
  }

  const document = await buildOwnDataExport(ctx)

  const request = await prisma.dataRequest.create({
    data: {
      collegeId: ctx.collegeId,
      userId: ctx.user.id,
      type: 'EXPORT',
      status: 'FULFILLED',
      decidedAt: now,
    },
    select: { id: true },
  })
  await bestEffort('audit DATA_EXPORTED', () =>
    writeAudit({
      collegeId: ctx.collegeId,
      actorId: ctx.user.id,
      action: 'DATA_EXPORTED',
      entityType: 'DataRequest',
      entityId: request.id,
      newValue: { exportedAt: now.toISOString() },
    }),
  )

  const date = now.toISOString().slice(0, 10)
  return new NextResponse(JSON.stringify(document, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="college-companion-export-${date}.json"`,
      'Cache-Control': 'no-store',
    },
  })
}
