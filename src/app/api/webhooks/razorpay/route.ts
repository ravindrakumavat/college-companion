import { NextResponse } from 'next/server'

import { prisma } from '@/lib/prisma'
import { markInvoicePaid } from '@/lib/billing'
import { verifyWebhookSignature } from '@/lib/razorpay'
import { captureException } from '@/lib/monitoring'

// POST /api/webhooks/razorpay (Phase 5, E1). Razorpay calls this on
// payment events; the HMAC signature over the RAW body is the only
// trust anchor — no session, no cookies. Fail closed: no webhook
// secret configured → 503, bad signature → 401. Idempotent:
// markInvoicePaid no-ops on an already-PAID invoice, so Razorpay
// retries and checkout-callback races are safe.

export async function POST(request: Request): Promise<NextResponse> {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim()
  if (!secret) {
    return NextResponse.json({ error: 'Webhook is not configured.' }, { status: 503 })
  }
  const rawBody = await request.text()
  const signature = request.headers.get('x-razorpay-signature')
  if (!verifyWebhookSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 })
  }
  try {
    const event = JSON.parse(rawBody) as {
      event?: string
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string; status?: string } }
        order?: { entity?: { id?: string; status?: string } }
      }
    }
    const payment = event.payload?.payment?.entity
    const orderId = payment?.order_id ?? event.payload?.order?.entity?.id
    const paid =
      event.event === 'payment.captured' ||
      event.event === 'order.paid' ||
      payment?.status === 'captured'
    if (!paid || !orderId) {
      // Acknowledge everything else so Razorpay stops retrying.
      return NextResponse.json({ ok: true, ignored: event.event ?? null })
    }
    const invoice = await prisma.invoice.findUnique({
      where: { razorpayOrderId: orderId },
      select: { id: true },
    })
    if (!invoice) {
      return NextResponse.json({ ok: true, ignored: 'unknown-order' })
    }
    const { alreadyPaid } = await markInvoicePaid({
      invoiceId: invoice.id,
      razorpayPaymentId: payment?.id ?? null,
      actorId: null,
      via: 'razorpay-webhook',
    })
    return NextResponse.json({ ok: true, alreadyPaid })
  } catch (error) {
    console.error('Razorpay webhook failed:', error)
    captureException(error, 'razorpay webhook')
    return NextResponse.json({ error: 'Webhook handling failed.' }, { status: 500 })
  }
}
