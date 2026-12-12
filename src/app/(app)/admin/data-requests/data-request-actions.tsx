'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { decideDataRequest } from '@/lib/actions/privacy'
import { runAction } from '@/lib/run-action'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'

// Decision controls for one pending deletion request (Phase 4, D3).
// Fulfilment anonymises the user — the confirm copy says exactly
// what happens so an admin never clicks blind. Rejection requires a
// reason, recorded on the request and shown to the requester.

export function DataRequestActions({
  requestId,
  userLabel,
}: {
  requestId: string
  userLabel: string
}) {
  const router = useRouter()
  const [fulfilOpen, setFulfilOpen] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [reason, setReason] = useState('')

  const decide = async (decision: 'FULFILLED' | 'REJECTED') => {
    await runAction(
      () => decideDataRequest({ requestId, decision, reason: reason.trim() || undefined }),
      (result) => {
        toast.success(result.message)
        setFulfilOpen(false)
        setRejectOpen(false)
        router.refresh()
      },
    )
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (required to reject)"
        className="w-56"
        aria-label="Decision reason"
      />
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => setRejectOpen(true)}>
          Reject
        </Button>
        <Button variant="destructive" size="sm" onClick={() => setFulfilOpen(true)}>
          Fulfil deletion
        </Button>
      </div>
      <ConfirmDialog
        open={fulfilOpen}
        onOpenChange={setFulfilOpen}
        title={`Delete ${userLabel}'s account?`}
        description="Their name, email, roll number and contact details are anonymised, and password, sessions, two-factor and push subscriptions are revoked immediately. Attendance, grade and complaint records are preserved without their identity. This cannot be undone."
        confirmLabel="Anonymise account"
        destructive
        onConfirm={() => void decide('FULFILLED')}
      />
      <ConfirmDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject this deletion request?"
        description="The requester sees your reason in Settings. A reason is required — type it in the box first."
        confirmLabel="Reject request"
        destructive
        onConfirm={() => void decide('REJECTED')}
      />
    </div>
  )
}
