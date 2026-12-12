import 'server-only'

import { prisma } from './prisma'
import { retentionCutoff } from './privacy'

// Retention purge (Phase 4, D3). Periods live in src/lib/privacy.ts
// (RETENTION_DAYS, unit-tested) and are documented in
// docs/legal/data-register.md. Only log/notification tables are
// purged; attendance, grades and complaints are NEVER deleted by
// retention (never-hard-delete rule).

export type RetentionSummary = {
  notifications: number
  notificationDeliveries: number
  aiRequestLogs: number
  auditLogs: number
  expiredSessions: number
  expiredVerifications: number
}

/** Daily purge, run by /api/cron/retention (CRON_SECRET auth, same
 * pattern as the digest cron). Idempotent: a second run deletes
 * nothing new. Counts are returned and logged — the dry-run
 * evidence is the count trend, and every delete is bounded by the
 * cutoff above. Notification deliveries go before notifications so
 * the SetNull FK never orphans mid-run (either order is safe). */
export async function runRetention(now: Date = new Date()): Promise<RetentionSummary> {
  const deliveries = await prisma.notificationDelivery.deleteMany({
    where: { createdAt: { lt: retentionCutoff('notificationDeliveries', now) } },
  })
  const notifications = await prisma.notification.deleteMany({
    where: { createdAt: { lt: retentionCutoff('notifications', now) } },
  })
  const aiLogs = await prisma.aiRequestLog.deleteMany({
    where: { createdAt: { lt: retentionCutoff('aiRequestLogs', now) } },
  })
  const auditLogs = await prisma.auditLog.deleteMany({
    where: { createdAt: { lt: retentionCutoff('auditLogs', now) } },
  })
  // Expired auth artefacts: sessions past expiry (revoked rows are
  // already deleted by better-auth) and spent verification tokens.
  const sessions = await prisma.session.deleteMany({
    where: { expiresAt: { lt: now } },
  })
  const verifications = await prisma.verification.deleteMany({
    where: { expiresAt: { lt: now } },
  })

  const summary: RetentionSummary = {
    notifications: notifications.count,
    notificationDeliveries: deliveries.count,
    aiRequestLogs: aiLogs.count,
    auditLogs: auditLogs.count,
    expiredSessions: sessions.count,
    expiredVerifications: verifications.count,
  }
  console.log('Retention purge:', JSON.stringify(summary))
  return summary
}
