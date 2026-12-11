'use server'

import { headers } from 'next/headers'
import { z } from 'zod'

import { prisma } from '@/lib/prisma'
import { bestEffort, type ActionResult } from '@/lib/action-result'
import { requireAuth, impersonationMarker } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { isPushConfigured } from '@/lib/push'

// Push subscription Server Actions (Phase 3, C3). The browser hands
// us the PushSubscription JSON it got from its push service; we store
// it against the signed-in user only — there is no parameter by
// which a subscription could be attached to someone else. Endpoint
// is globally unique: re-subscribing upserts, and a browser that
// changes hands moves the row to the new user (the old user stops
// receiving pushes on a device they no longer hold).

const subscriptionSchema = z.object({
  endpoint: z.url().max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(512),
  }),
})

export async function subscribePush(subscription: unknown): Promise<ActionResult> {
  const ctx = await requireAuth()
  // A support session must not register its own device for the
  // target's notifications — same rule as calendar feed rotation.
  if (ctx.impersonation) {
    return { ok: false, message: 'Cannot enable push during a support session.' }
  }
  if (!ctx.collegeId) {
    return { ok: false, message: 'Push notifications are for college accounts.' }
  }
  if (!isPushConfigured()) {
    return { ok: false, message: 'Push notifications are not set up yet.' }
  }
  const parsed = subscriptionSchema.safeParse(subscription)
  if (!parsed.success) {
    return { ok: false, message: 'That subscription looks invalid. Try again.' }
  }
  try {
    const userAgent = (await headers()).get('user-agent')?.slice(0, 512) ?? null
    const row = await prisma.pushSubscription.upsert({
      where: { endpoint: parsed.data.endpoint },
      create: {
        collegeId: ctx.collegeId,
        userId: ctx.user.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent,
      },
      update: {
        collegeId: ctx.collegeId,
        userId: ctx.user.id,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent,
      },
      select: { id: true },
    })
    await bestEffort('Push subscribe audit', () =>
      writeAudit({
        collegeId: ctx.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'PUSH_SUBSCRIBED',
        entityType: 'PushSubscription',
        entityId: row.id,
      }),
    )
    return { ok: true, message: 'Push notifications enabled on this device.' }
  } catch (error) {
    console.error('Subscribing to push failed:', error)
    return { ok: false, message: 'Could not enable push notifications. Try again.' }
  }
}

const unsubscribeSchema = z.object({ endpoint: z.url().max(2048) })

export async function unsubscribePush(input: unknown): Promise<ActionResult> {
  const ctx = await requireAuth()
  if (ctx.impersonation) {
    return { ok: false, message: 'Cannot change push during a support session.' }
  }
  const parsed = unsubscribeSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, message: 'That subscription looks invalid. Try again.' }
  }
  try {
    // Own rows only: another user's endpoint reads as not found.
    const deleted = await prisma.pushSubscription.deleteMany({
      where: { endpoint: parsed.data.endpoint, userId: ctx.user.id },
    })
    if (deleted.count > 0) {
      await bestEffort('Push unsubscribe audit', () =>
        writeAudit({
          collegeId: ctx.collegeId,
          actorId: ctx.user.id,
          impersonation: impersonationMarker(ctx),
          action: 'PUSH_UNSUBSCRIBED',
          entityType: 'PushSubscription',
          entityId: ctx.user.id,
        }),
      )
    }
    return { ok: true, message: 'Push notifications disabled on this device.' }
  } catch (error) {
    console.error('Unsubscribing from push failed:', error)
    return { ok: false, message: 'Could not disable push notifications. Try again.' }
  }
}
