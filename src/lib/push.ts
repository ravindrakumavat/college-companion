import 'server-only'

import { sendNotification, WebPushError } from 'web-push'

import { prisma } from './prisma'

// Web push sender (Phase 3, C3). Standard Web Push with VAPID — no
// paid push service; the browser's own push service (FCM/Mozilla/
// Apple) delivers. Keys come from environment variables only
// (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT); Ravindra
// generates a pair with `npx web-push generate-vapid-keys` and sets
// them in Vercel himself — keys are never committed or hardcoded.
// Without keys, push is simply not configured: the Settings UI hides
// the section and dispatch skips the channel (no delivery rows —
// there is no decision to log when the channel does not exist).
//
// The private key never reaches the browser; only the public key is
// handed to the client (server component prop) so it can subscribe.

export type PushPayload = {
  title: string
  body: string
  /** App-relative deep link opened on notification click. */
  url: string
}

export type PushSendResult =
  | { status: 'sent'; endpoints: number }
  | { status: 'no-subscriptions' }
  | { status: 'failed'; reason: string }

function vapidConfig(): { subject: string; publicKey: string; privateKey: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
  const subject = process.env.VAPID_SUBJECT?.trim()
  if (!publicKey || !privateKey || !subject) return null
  // .env.example placeholders must not count as configured.
  if (publicKey.startsWith('your-') || privateKey.startsWith('your-')) return null
  return { subject, publicKey, privateKey }
}

export function isPushConfigured(): boolean {
  return vapidConfig() !== null
}

/** Public key for the client subscribe call; null when unconfigured. */
export function vapidPublicKey(): string | null {
  return vapidConfig()?.publicKey ?? null
}

/**
 * Send one payload to every device the user subscribed. Dead
 * endpoints (push service says 404/410 — browser unsubscribed or
 * subscription expired) are deleted so they are never retried.
 * Returns an aggregate result for the delivery log; never throws.
 */
export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
): Promise<PushSendResult> {
  const vapid = vapidConfig()
  if (!vapid) return { status: 'failed', reason: 'Push is not configured.' }

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  })
  if (subscriptions.length === 0) return { status: 'no-subscriptions' }

  const body = JSON.stringify(payload)
  let sent = 0
  let lastFailure: string | null = null
  const deadIds: string[] = []

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          { vapidDetails: vapid, TTL: 24 * 60 * 60 },
        )
        sent += 1
      } catch (error) {
        if (
          error instanceof WebPushError &&
          (error.statusCode === 404 || error.statusCode === 410)
        ) {
          deadIds.push(sub.id)
          lastFailure = 'Subscription expired — removed.'
        } else if (error instanceof WebPushError) {
          // Status only, never the provider body (C2 honesty rule).
          lastFailure = `Push service responded ${error.statusCode}.`
        } else {
          lastFailure = 'Push send failed.'
        }
      }
    }),
  )

  if (deadIds.length > 0) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: deadIds } } }).catch(() => {
      // Cleanup is best-effort; a surviving dead row is retried and
      // re-detected next send, never a user-facing failure.
    })
  }

  if (sent > 0) return { status: 'sent', endpoints: sent }
  if (deadIds.length === subscriptions.length) return { status: 'no-subscriptions' }
  return { status: 'failed', reason: lastFailure ?? 'Push send failed.' }
}
