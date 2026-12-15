'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { runAction } from '@/lib/run-action'
import { approveSignupRequest, rejectSignupRequest } from '@/lib/actions/onboarding'
import type { SignupRequestItem } from '@/lib/onboarding-data'
import { cn } from '@/lib/utils'

const statusStyle: Record<SignupRequestItem['status'], string> = {
  PENDING:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  APPROVED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  REJECTED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function SignupRequestsView({ requests }: { requests: SignupRequestItem[] }) {
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const [reasons, setReasons] = React.useState<Record<string, string>>({})
  const pendingCount = requests.filter((r) => r.status === 'PENDING').length

  function decide(
    action: typeof approveSignupRequest,
    request: SignupRequestItem,
    withReason: boolean,
  ) {
    const fd = new FormData()
    fd.set('requestId', request.id)
    if (withReason) fd.set('reason', reasons[request.id] ?? '')
    startTransition(async () => {
      await runAction(
        () => action(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform"
        title="Signup requests"
        description="Colleges that asked for a free pilot (one department, one term). Approving creates the tenant on a trial and emails the first admin an activation link."
      />

      {requests.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No signup requests yet. Colleges apply from the public{' '}
            <Link href="/request-access" className="underline">
              request-access page
            </Link>
            .
          </p>
        </GlassCard>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            {pendingCount} waiting for review · {requests.length} total
          </p>
          <div className="space-y-4">
            {requests.map((request) => (
              <GlassCard key={request.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{request.collegeName}</p>
                    <p className="text-muted-foreground mt-0.5 text-sm">
                      {request.city}, {request.state}
                      {request.approxStudents
                        ? ` · ~${request.approxStudents.toLocaleString('en-IN')} students`
                        : ''}{' '}
                      · asked {formatDate(request.createdAt)}
                    </p>
                    <p className="text-muted-foreground mt-0.5 text-sm">
                      {request.contactName} · {request.contactEmail}
                      {request.contactPhone ? ` · ${request.contactPhone}` : ''}
                    </p>
                  </div>
                  <Badge variant="outline" className={cn(statusStyle[request.status])}>
                    {request.status}
                  </Badge>
                </div>
                {request.message ? (
                  <p className="bg-muted rounded-lg p-3 text-sm leading-relaxed">
                    {request.message}
                  </p>
                ) : null}
                {request.status === 'APPROVED' && request.collegeId ? (
                  <p className="text-sm">
                    Tenant created:{' '}
                    <Link
                      href={`/platform/colleges/${request.collegeId}`}
                      className="text-primary hover:underline"
                    >
                      open college
                    </Link>
                  </p>
                ) : null}
                {request.status === 'REJECTED' && request.decisionReason ? (
                  <p className="text-muted-foreground text-sm">
                    Rejected: {request.decisionReason}
                  </p>
                ) : null}
                {request.status === 'PENDING' ? (
                  <div className="flex flex-wrap items-end gap-3 border-t pt-3">
                    <Button
                      size="sm"
                      disabled={isPending}
                      onClick={() => decide(approveSignupRequest, request, false)}
                    >
                      Approve — create trial college
                    </Button>
                    <div className="grid gap-1.5">
                      <Label htmlFor={`reason-${request.id}`}>Reason if rejecting</Label>
                      <Input
                        id={`reason-${request.id}`}
                        value={reasons[request.id] ?? ''}
                        onChange={(event) =>
                          setReasons((prev) => ({ ...prev, [request.id]: event.target.value }))
                        }
                        placeholder="e.g. Duplicate of an earlier request"
                        className="w-72"
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => decide(rejectSignupRequest, request, true)}
                    >
                      Reject
                    </Button>
                  </div>
                ) : null}
              </GlassCard>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
