'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { startCheckout, verifyCheckoutPayment } from '@/lib/actions/billing'

// Razorpay checkout (Phase 5, E1). checkout.js loads from
// checkout.razorpay.com (CSP allows that host for script/frame/
// connect — see proxy.ts). The server creates the order and verifies
// the success signature; the webhook is the backstop, so a closed
// tab after paying still activates via webhook.
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void }
  }
}

function loadCheckoutScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true)
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

export function PayInvoiceButton({ invoiceId }: { invoiceId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function pay() {
    setBusy(true)
    try {
      const form = new FormData()
      form.set('invoiceId', invoiceId)
      const start = await startCheckout(form)
      if (!start.ok || !start.orderId || !start.keyId) {
        toast.error(start.message)
        return
      }
      if (!(await loadCheckoutScript()) || !window.Razorpay) {
        toast.error('Payment window could not load — check your connection and try again.')
        return
      }
      const checkout = new window.Razorpay({
        key: start.keyId,
        amount: start.amountPaise,
        currency: 'INR',
        name: 'College Companion',
        description: `Invoice ${start.invoiceNumber ?? ''}`,
        order_id: start.orderId,
        handler: async (response: {
          razorpay_order_id: string
          razorpay_payment_id: string
          razorpay_signature: string
        }) => {
          const verify = new FormData()
          verify.set('invoiceId', invoiceId)
          verify.set('razorpayOrderId', response.razorpay_order_id)
          verify.set('razorpayPaymentId', response.razorpay_payment_id)
          verify.set('razorpaySignature', response.razorpay_signature)
          const result = await verifyCheckoutPayment(verify)
          if (result.ok) {
            toast.success(result.message)
            router.refresh()
          } else {
            toast.error(result.message)
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      })
      checkout.open()
    } catch {
      toast.error('Something went wrong — try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button size="sm" onClick={pay} disabled={busy}>
      {busy ? 'Opening…' : 'Pay online'}
    </Button>
  )
}
