'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { runAction } from '@/lib/run-action'
import { submitFeatureRequest } from '@/lib/actions/feature-requests'
import type { FeatureRequestItem, FeatureRequestStatus } from '@/lib/feature-requests'
import { cn } from '@/lib/utils'

const statusStyle: Record<FeatureRequestStatus, string> = {
  NEW: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  PLANNED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  BUILT:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  DECLINED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

const statusLabel: Record<FeatureRequestStatus, string> = {
  NEW: 'Logged',
  PLANNED: 'Planned',
  BUILT: 'Built',
  DECLINED: 'Not planned',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function AdminFeatureRequestsView({ requests }: { requests: FeatureRequestItem[] }) {
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const formRef = React.useRef<HTMLFormElement>(null)

  function submit(formData: FormData) {
    startTransition(async () => {
      await runAction(
        () => submitFeatureRequest(formData),
        (res) => {
          toast.success(res.message)
          formRef.current?.reset()
          router.refresh()
        },
      )
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Feature requests"
        description="Tell us what your college needs. We build what multiple colleges ask for, and you can track your requests here."
      />

      <GlassCard className="space-y-4 p-5">
        <p className="font-medium">Request a feature</p>
        <form ref={formRef} action={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="admin-fr-title">What do you need?</Label>
            <Input
              id="admin-fr-title"
              name="title"
              required
              maxLength={140}
              placeholder="e.g. Bulk SMS alerts to parents"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="admin-fr-description">Why, and how would you use it? (optional)</Label>
            <Textarea id="admin-fr-description" name="description" rows={3} maxLength={2000} />
          </div>
          <Button type="submit" disabled={isPending}>
            Send request
          </Button>
        </form>
      </GlassCard>

      {requests.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            Your college has not requested anything yet. Anything missing for your faculty or
            students? Ask above.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-3">
          {requests.map((request) => (
            <GlassCard key={request.id} className="space-y-1.5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <p className="font-medium">{request.title}</p>
                <Badge variant="outline" className={cn(statusStyle[request.status])}>
                  {statusLabel[request.status]}
                </Badge>
              </div>
              {request.description ? (
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {request.description}
                </p>
              ) : null}
              <p className="text-muted-foreground text-sm">
                Asked by {request.requestedBy} · {formatDate(request.createdAt)}
              </p>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  )
}
