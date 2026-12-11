'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { runAction } from '@/lib/run-action'
import { createCollege } from '@/lib/actions/platform'

const PLANS = ['CORE', 'PLUS', 'PRO'] as const

export function CreateCollegeForm() {
  const router = useRouter()
  const [plan, setPlan] = useState<(typeof PLANS)[number]>('PLUS')
  const [isPending, startTransition] = useTransition()

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    formData.set('plan', plan)
    startTransition(async () => {
      await runAction(
        () => createCollege(formData),
        (result) => {
          toast.success(result.message)
          const collegeId = (result as { collegeId?: string }).collegeId
          // Soft navigation: a hard redirect would kill the toast,
          // which carries the honest warning when the admin invite
          // email could not be sent.
          if (collegeId) {
            router.push(`/platform/colleges/${collegeId}`)
          } else {
            router.push('/platform')
          }
        },
      )
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform"
        title="New college"
        description="Create the tenant, its plan and limits, and invite its first college admin. The college starts as a trial with no terms, subjects or users."
      />
      <GlassCard className="max-w-2xl p-6">
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-1.5">
            <Label htmlFor="name">College name</Label>
            <Input
              id="name"
              name="name"
              required
              minLength={2}
              maxLength={100}
              placeholder="Vivekanand Education Society's Institute of Technology"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="slug">Slug</Label>
              <Input
                id="slug"
                name="slug"
                required
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                placeholder="vesit"
              />
              <p className="text-muted-foreground text-xs">
                Lowercase letters, numbers and hyphens. Must be unique.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="domain">College domain (optional)</Label>
              <Input id="domain" name="domain" placeholder="vesit.edu.in" />
              <p className="text-muted-foreground text-xs">
                Sign-in emails must match this domain when set.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="plan">Plan</Label>
              <Select value={plan} onValueChange={(v) => setPlan(v as (typeof PLANS)[number])}>
                <SelectTrigger id="plan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PLANS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="studentLimit">Student limit (optional)</Label>
              <Input
                id="studentLimit"
                name="studentLimit"
                type="number"
                min={1}
                max={100000}
                placeholder="Unlimited"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="storageLimitMb">Storage limit, MB (optional)</Label>
              <Input
                id="storageLimitMb"
                name="storageLimitMb"
                type="number"
                min={1}
                max={102400}
                placeholder="Unlimited"
              />
            </div>
          </div>
          <p className="text-muted-foreground text-xs">
            Empty limits mean unlimited — only for internal or demo tenants.
          </p>
          <div className="border-t pt-5">
            <p className="mb-4 text-sm font-semibold">First college admin</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="adminName">Admin name</Label>
                <Input
                  id="adminName"
                  name="adminName"
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="Dr. Kavita Deshmukh"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="adminEmail">Admin email</Label>
                <Input
                  id="adminEmail"
                  name="adminEmail"
                  type="email"
                  required
                  placeholder="admin@vesit.edu.in"
                />
              </div>
            </div>
            <p className="text-muted-foreground mt-2 text-xs">
              They receive an activation email and set their password from it. If email is not
              configured, the college is still created — the invite must be re-sent later.
            </p>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Creating…' : 'Create college'}
            </Button>
            <Button type="button" variant="outline" onClick={() => router.push('/platform')}>
              Cancel
            </Button>
          </div>
        </form>
      </GlassCard>
    </div>
  )
}
