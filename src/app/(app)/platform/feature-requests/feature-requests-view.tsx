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
import {
  createPlatformFeatureRequest,
  setFeatureRequestStatus,
} from '@/lib/actions/feature-requests'
import {
  groupFeatureRequests,
  groupStatus,
  type FeatureRequestItem,
  type FeatureRequestStatus,
} from '@/lib/feature-requests'
import { cn } from '@/lib/utils'

const STATUSES: FeatureRequestStatus[] = ['NEW', 'PLANNED', 'BUILT', 'DECLINED']

const statusStyle: Record<FeatureRequestStatus, string> = {
  NEW: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  PLANNED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  BUILT:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  DECLINED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

const selectClass =
  'border-input bg-background h-9 rounded-md border px-2 text-sm shadow-xs outline-none'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function FeatureRequestsView({
  requests,
  colleges,
}: {
  requests: FeatureRequestItem[]
  colleges: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const formRef = React.useRef<HTMLFormElement>(null)
  const groups = groupFeatureRequests(requests)

  function create(formData: FormData) {
    startTransition(async () => {
      await runAction(
        () => createPlatformFeatureRequest(formData),
        (res) => {
          toast.success(res.message)
          formRef.current?.reset()
          router.refresh()
        },
      )
    })
  }

  function setStatus(requestId: string, status: string) {
    const fd = new FormData()
    fd.set('requestId', requestId)
    fd.set('status', status)
    startTransition(async () => {
      await runAction(
        () => setFeatureRequestStatus(fd),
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
        title="Feature requests"
        description="Every request, grouped by idea. The college count is the signal: build what multiple colleges need, configure what one college needs, say no to one-off forks."
      />

      <GlassCard className="space-y-4 p-5">
        <p className="font-medium">Log a request</p>
        <form ref={formRef} action={create} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="fr-title">Title</Label>
            <Input
              id="fr-title"
              name="title"
              required
              maxLength={140}
              placeholder="Bulk SMS alerts"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fr-requested-by">Who asked</Label>
            <Input
              id="fr-requested-by"
              name="requestedBy"
              required
              maxLength={140}
              placeholder="Name / role / email as given"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fr-college">College (optional)</Label>
            <select id="fr-college" name="collegeId" className={cn(selectClass, 'w-full')}>
              <option value="">No college yet</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fr-description">Details (optional)</Label>
            <Textarea id="fr-description" name="description" rows={2} maxLength={2000} />
          </div>
          <div>
            <Button type="submit" disabled={isPending}>
              Log request
            </Button>
          </div>
        </form>
      </GlassCard>

      {groups.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No feature requests yet. College admins can submit from their admin menu; log anything
            you hear on calls or demos above.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <GlassCard key={group.key} className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{group.title}</p>
                  <p className="text-muted-foreground mt-0.5 text-sm">
                    {group.collegeCount === 0
                      ? 'No college tagged yet'
                      : `${group.collegeCount} college${group.collegeCount === 1 ? '' : 's'} asked: ${group.collegeNames.join(', ')}`}{' '}
                    · {group.requests.length} request{group.requests.length === 1 ? '' : 's'} ·
                    latest {formatDate(group.latestAt)}
                  </p>
                </div>
                <Badge variant="outline" className={cn(statusStyle[groupStatus(group)])}>
                  {groupStatus(group)}
                </Badge>
              </div>
              <div className="space-y-2">
                {group.requests.map((request) => (
                  <div
                    key={request.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <p className="text-muted-foreground">
                      {request.collegeName ?? 'Platform'} · {request.requestedBy} ·{' '}
                      {formatDate(request.createdAt)}
                      {request.description ? ` — ${request.description}` : ''}
                    </p>
                    <label className="flex items-center gap-2">
                      <span className="sr-only">Status for request from {request.requestedBy}</span>
                      <select
                        className={selectClass}
                        value={request.status}
                        disabled={isPending}
                        onChange={(e) => setStatus(request.id, e.target.value)}
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ))}
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  )
}
