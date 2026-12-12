import 'server-only'

import { createHmac, timingSafeEqual } from 'node:crypto'

// Razorpay via plain fetch, no SDK (Phase 5, E1) — same pattern as
// Resend/Gemini. Test-mode keys plug in via env; missing keys =
// checkout disabled cleanly, manual payment recording still works.
// The secret never leaves the server; the key id is public by design
// (checkout.js needs it in the browser).

export function razorpayKeyId(): string | null {
  return process.env.RAZORPAY_KEY_ID?.trim() || null
}

export function isRazorpayConfigured(): boolean {
  return Boolean(razorpayKeyId() && process.env.RAZORPAY_KEY_SECRET?.trim())
}

export type RazorpayOrder = { id: string; amount: number; currency: string }

export async function createRazorpayOrder(input: {
  amountPaise: number
  receipt: string
}): Promise<RazorpayOrder> {
  const keyId = razorpayKeyId()
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim()
  if (!keyId || !secret) throw new Error('Razorpay is not configured.')
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}`,
    },
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: 'INR',
      receipt: input.receipt,
    }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    // Status only — provider bodies can echo request detail.
    throw new Error(`Razorpay order creation failed (HTTP ${response.status}).`)
  }
  const data = (await response.json()) as { id: string; amount: number; currency: string }
  return { id: data.id, amount: data.amount, currency: data.currency }
}

/** Webhook signature: HMAC-SHA256 of the raw body with the webhook
 * secret, hex, compared in constant time. Pure — unit-tested. */
export function verifyWebhookSignature(
  rawBody: string,
  signature: string | null,
  secret: string | undefined,
): boolean {
  if (!signature || !secret) return false
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(signature.trim())
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Checkout success signature: HMAC-SHA256 of "orderId|paymentId"
 * with the key secret (Razorpay's documented scheme). */
export function verifyCheckoutSignature(input: {
  orderId: string
  paymentId: string
  signature: string | null
  secret: string | undefined
}): boolean {
  if (!input.signature || !input.secret) return false
  const expected = createHmac('sha256', input.secret)
    .update(`${input.orderId}|${input.paymentId}`)
    .digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(input.signature.trim())
  return a.length === b.length && timingSafeEqual(a, b)
}
