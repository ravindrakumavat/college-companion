import 'server-only'

import { prisma } from './prisma'
import { getCollegeSettings, type NotificationEventKey } from './college-settings'
import { notificationEmailLayout, sendEmail } from './email'
import { parseNotificationPrefs, type EmailEventKey } from './notification-prefs'
import { isPushConfigured, sendPushToUser } from './push'
import { SITE_URL } from './site'
import { collegeHasFeature } from './subscription'
import { productNameOf, type CollegeBranding } from './branding'

// Channel dispatch (Phase 3: C2 email, C3 push). Called by
// notifications.ts after in-app rows are created, for event-keyed
// notifications only (the five A5 events; no-event notifications —
// submission receipts, note publishes, support-session notices —
// stay in-app only).
//
// Email decision order per recipient, every outcome delivery-logged:
//   1. user email preference for the event off → SUPPRESSED
//   2. college digest mode, user digest opt-in, or quiet hours now
//      → QUEUED (the daily digest cron sends one grouped email)
//   3. otherwise send now → SENT / LOGGED (no API key) / FAILED
// Push decision order per recipient, every outcome delivery-logged:
//   1. master push switch or per-event push preference off → SUPPRESSED
//   2. quiet hours now → SUPPRESSED (push is immediate-only; the
//      daily email digest is the held-delivery mechanism, a push
//      arriving hours late is noise, not a reminder)
//   3. no subscribed device → SUPPRESSED
//   4. otherwise send now → SENT / FAILED
// When VAPID keys are not configured the push channel does not
// exist: dispatch skips it entirely and writes no rows.
// The college event toggle (A5) gates before this module is reached:
// a switched-off event creates no in-app row and no delivery row.
//
// Dispatch never throws into the triggering action; notifications.ts
// wraps it in bestEffort, and per-recipient sends are isolated.

export type EmailRecipient = { userId: string; notificationId: string | null }

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** Current HH:MM in Asia/Kolkata — quiet hours are college-local. */
function kolkataTime(now: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  }).format(now)
}

/** Quiet-hours window check; windows may wrap midnight (22:00–07:00). */
export function inQuietHours(
  quietHours: { start: string; end: string } | null,
  now: Date,
): boolean {
  if (!quietHours) return false
  const t = kolkataTime(now)
  const { start, end } = quietHours
  if (start === end) return false
  return start < end ? t >= start && t < end : t >= start || t < end
}

function notificationEmail(title: string, body: string, branding: CollegeBranding) {
  const link = `${SITE_URL}/notifications`
  const product = productNameOf(branding)
  return {
    subject: title,
    html: notificationEmailLayout(
      escapeHtml(title),
      `<p>${escapeHtml(body)}</p>
<p><a href="${link}">Open ${escapeHtml(product)}</a></p>
<p style="color:#6b7280;font-size:13px">You are receiving this because email notifications are on in your ${escapeHtml(product)} settings.</p>`,
      branding,
    ),
    text: `${title}\n\n${body}\n\nOpen ${product}: ${link}`,
  }
}

export async function dispatchEmailNotifications(input: {
  collegeId: string
  recipients: EmailRecipient[]
  title: string
  body: string
  /** A5 event key, or a cron marker (deadlineReminder). Preference
   * lookup uses prefEvent when the marker differs from the toggle. */
  event: string
  prefEvent: EmailEventKey
  relatedId?: string | null
}): Promise<void> {
  if (input.recipients.length === 0) return
  // Plan gate (E1): email delivery is a Plus feature. In-app
  // notifications are unaffected; delivery rows record the reason.
  const planAllows = await collegeHasFeature(input.collegeId, 'notifications')
  const [settings, users] = await Promise.all([
    getCollegeSettings(input.collegeId),
    prisma.user.findMany({
      where: { id: { in: input.recipients.map((r) => r.userId) }, collegeId: input.collegeId },
      select: { id: true, email: true, isActive: true, notificationPrefs: true },
    }),
  ])
  const userById = new Map(users.map((u) => [u.id, u]))
  const defaults = settings.notificationDefaults
  const quiet = inQuietHours(defaults.quietHours, new Date())
  const email = notificationEmail(input.title, input.body, settings.branding)

  type Decision = {
    recipient: EmailRecipient
    action: 'send' | 'queue' | 'suppress'
    reason?: string
    to?: string
  }
  const decisions: Decision[] = input.recipients.map((recipient) => {
    if (!planAllows) {
      return {
        recipient,
        action: 'suppress' as const,
        reason: 'Email notifications are not included in this college plan.',
      }
    }
    const user = userById.get(recipient.userId)
    if (!user || !user.isActive) {
      return { recipient, action: 'suppress', reason: 'Account inactive or not found.' }
    }
    const prefs = parseNotificationPrefs(user.notificationPrefs)
    if (!prefs.email[input.prefEvent]) {
      return {
        recipient,
        action: 'suppress',
        reason: 'Email turned off for this event in Settings.',
      }
    }
    if (defaults.digest) {
      return { recipient, action: 'queue', reason: 'College digest mode.', to: user.email }
    }
    if (prefs.dailySummary) {
      return { recipient, action: 'queue', reason: 'Daily digest opted in.', to: user.email }
    }
    if (quiet) {
      return {
        recipient,
        action: 'queue',
        reason: 'Quiet hours — held for digest.',
        to: user.email,
      }
    }
    return { recipient, action: 'send', to: user.email }
  })

  const base = {
    collegeId: input.collegeId,
    channel: 'EMAIL' as const,
    event: input.event,
    relatedId: input.relatedId ?? null,
    title: input.title,
    body: input.body,
  }

  const held = decisions.filter((d) => d.action !== 'send')
  if (held.length > 0) {
    await prisma.notificationDelivery.createMany({
      data: held.map((d) => ({
        ...base,
        userId: d.recipient.userId,
        notificationId: d.recipient.notificationId,
        status: d.action === 'queue' ? ('QUEUED' as const) : ('SUPPRESSED' as const),
        reason: d.reason ?? null,
      })),
    })
  }

  // Pace sends: Resend free tier is 2 requests/second, so parallel
  // batches burst into 429s (live 2026-12-11). Sequential with a
  // 550ms gap stays under the limit; sendEmail also retries 429.
  const toSend = decisions.filter((d) => d.action === 'send' && d.to)
  for (const d of toSend) {
    await (async () => {
      const result = await sendEmail({ to: d.to!, ...email, branding: settings.branding })
      await prisma.notificationDelivery.create({
        data: {
          ...base,
          userId: d.recipient.userId,
          notificationId: d.recipient.notificationId,
          status:
            result.status === 'sent' ? 'SENT' : result.status === 'logged' ? 'LOGGED' : 'FAILED',
          reason: result.status === 'sent' ? null : result.reason,
          providerId: result.status === 'sent' ? result.providerId : null,
          sentAt: result.status === 'sent' ? new Date() : null,
        },
      })
    })()
    await new Promise((r) => setTimeout(r, 550))
  }
}

export async function dispatchPushNotifications(input: {
  collegeId: string
  recipients: EmailRecipient[]
  title: string
  body: string
  event: string
  prefEvent: EmailEventKey
  relatedId?: string | null
}): Promise<void> {
  // No VAPID keys → the channel does not exist; skip silently.
  // Plan gate (E1): push is a Plus feature, same silent skip.
  if (input.recipients.length === 0 || !isPushConfigured()) return
  if (!(await collegeHasFeature(input.collegeId, 'notifications'))) return
  const userIds = input.recipients.map((r) => r.userId)
  const [settings, users, subscriptionCounts] = await Promise.all([
    getCollegeSettings(input.collegeId),
    prisma.user.findMany({
      where: { id: { in: userIds }, collegeId: input.collegeId },
      select: { id: true, isActive: true, notificationPrefs: true },
    }),
    prisma.pushSubscription.groupBy({
      by: ['userId'],
      where: { userId: { in: userIds }, collegeId: input.collegeId },
      _count: { _all: true },
    }),
  ])
  const userById = new Map(users.map((u) => [u.id, u]))
  const devicesByUser = new Map(subscriptionCounts.map((c) => [c.userId, c._count._all]))
  const quiet = inQuietHours(settings.notificationDefaults.quietHours, new Date())

  type Decision = { recipient: EmailRecipient; action: 'send' | 'suppress'; reason?: string }
  const decisions: Decision[] = input.recipients.map((recipient) => {
    const user = userById.get(recipient.userId)
    if (!user || !user.isActive) {
      return { recipient, action: 'suppress', reason: 'Account inactive or not found.' }
    }
    const prefs = parseNotificationPrefs(user.notificationPrefs)
    if (!prefs.push) {
      return { recipient, action: 'suppress', reason: 'Push turned off in Settings.' }
    }
    if (!prefs.pushEvents[input.prefEvent]) {
      return {
        recipient,
        action: 'suppress',
        reason: 'Push turned off for this event in Settings.',
      }
    }
    if (quiet) {
      return { recipient, action: 'suppress', reason: 'Quiet hours — push is immediate-only.' }
    }
    if (!devicesByUser.get(recipient.userId)) {
      return { recipient, action: 'suppress', reason: 'No subscribed device.' }
    }
    return { recipient, action: 'send' }
  })

  const base = {
    collegeId: input.collegeId,
    channel: 'PUSH' as const,
    event: input.event,
    relatedId: input.relatedId ?? null,
    title: input.title,
    body: input.body,
  }

  const suppressed = decisions.filter((d) => d.action === 'suppress')
  if (suppressed.length > 0) {
    await prisma.notificationDelivery.createMany({
      data: suppressed.map((d) => ({
        ...base,
        userId: d.recipient.userId,
        notificationId: d.recipient.notificationId,
        status: 'SUPPRESSED' as const,
        reason: d.reason ?? null,
      })),
    })
  }

  const toSend = decisions.filter((d) => d.action === 'send')
  for (let i = 0; i < toSend.length; i += 10) {
    await Promise.all(
      toSend.slice(i, i + 10).map(async (d) => {
        const result = await sendPushToUser(d.recipient.userId, {
          title: input.title,
          body: input.body,
          url: '/notifications',
        })
        await prisma.notificationDelivery.create({
          data: {
            ...base,
            userId: d.recipient.userId,
            notificationId: d.recipient.notificationId,
            status:
              result.status === 'sent'
                ? 'SENT'
                : result.status === 'no-subscriptions'
                  ? 'SUPPRESSED'
                  : 'FAILED',
            reason:
              result.status === 'sent'
                ? null
                : result.status === 'no-subscriptions'
                  ? 'Subscription expired — removed.'
                  : result.reason,
            sentAt: result.status === 'sent' ? new Date() : null,
          },
        })
      }),
    )
  }
}

/** Convenience for cron/auth paths that already know the college
 * event toggle outcome. Re-exported type for callers. */
export type { NotificationEventKey }
