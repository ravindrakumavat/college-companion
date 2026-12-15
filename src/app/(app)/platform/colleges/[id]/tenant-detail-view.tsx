'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ShieldAlert,
  Ban,
  CheckCircle2,
  Users,
  GraduationCap,
  HardDrive,
  Sparkles,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type { ImpersonationListItem, TenantDetail, TenantUserItem } from '@/lib/platform-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { runAction } from '@/lib/run-action'
import {
  updatePlan,
  suspendCollege,
  reactivateCollege,
  startImpersonation,
  endImpersonationFromTenant,
  setEmailDomainVerified,
} from '@/lib/actions/platform'
import { issueInvoiceAction, recordManualPayment, voidInvoice } from '@/lib/actions/billing'
import { resetDemoCollege } from '@/lib/actions/onboarding'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { MAX_IMPERSONATION_MINUTES } from '@/lib/impersonation-constants'

const PLANS = ['CORE', 'PLUS', 'PRO'] as const

const sessionStyle: Record<ImpersonationListItem['status'], string> = {
  ACTIVE:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  ENDED: 'bg-muted text-muted-foreground border-border',
  EXPIRED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatMoney(paise: number): string {
  // Amounts are stored in paise (INR) — see the Invoice model.
  return `₹${(paise / 100).toFixed(2)}`
}

export function TenantDetailView({
  tenant,
  users,
  sessions,
}: {
  tenant: TenantDetail
  users: TenantUserItem[]
  sessions: ImpersonationListItem[]
}) {
  const router = useRouter()
  const [plan, setPlan] = useState<(typeof PLANS)[number]>(tenant.subscription?.plan ?? 'PLUS')
  const [aiEnabled, setAiEnabled] = useState(tenant.subscription?.aiEnabled ?? false)
  const [isPending, startTransition] = useTransition()
  const [suspendReason, setSuspendReason] = useState('')
  const [impUserId, setImpUserId] = useState('')
  const [impReason, setImpReason] = useState('')
  const [impDuration, setImpDuration] = useState('30')
  const [resetOpen, setResetOpen] = useState(false)
  const [emailVerified, setEmailVerified] = useState(tenant.branding.emailDomainVerified)

  const [invoicePlan, setInvoicePlan] = useState<(typeof PLANS)[number]>(
    tenant.subscription?.plan ?? 'PLUS',
  )
  const issueInvoice = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('collegeId', tenant.id)
    fd.set('plan', invoicePlan)
    startTransition(async () => {
      await runAction(
        () => issueInvoiceAction(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }
  const invoiceAction = (action: typeof recordManualPayment, invoiceId: string) => {
    const fd = new FormData()
    fd.set('invoiceId', invoiceId)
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

  const activeSession = sessions.find((s) => s.status === 'ACTIVE')
  const health = tenant.health
  const studentLimit = tenant.subscription?.studentLimit ?? null
  const storageLimitMb = tenant.subscription?.storageLimitMb ?? null

  const submitPlan = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('plan', plan)
    fd.set('aiEnabled', String(aiEnabled))
    startTransition(async () => {
      await runAction(
        () => updatePlan(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const toggleEmailVerified = (verified: boolean) => {
    setEmailVerified(verified)
    const fd = new FormData()
    fd.set('collegeId', tenant.id)
    fd.set('verified', String(verified))
    startTransition(async () => {
      await runAction(
        () => setEmailDomainVerified(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const suspend = () => {
    const fd = new FormData()
    fd.set('collegeId', tenant.id)
    fd.set('reason', suspendReason)
    startTransition(async () => {
      await runAction(
        () => suspendCollege(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const reactivate = () => {
    const fd = new FormData()
    fd.set('collegeId', tenant.id)
    startTransition(async () => {
      await runAction(
        () => reactivateCollege(fd),
        (res) => {
          toast.success(res.message)
          router.refresh()
        },
      )
    })
  }

  const startSession = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('collegeId', tenant.id)
    fd.set('durationMinutes', impDuration)
    startTransition(async () => {
      await runAction(
        () => startImpersonation(fd),
        (res) => {
          toast.success(res.message)
          const redirectTo = (res as { redirectTo?: string }).redirectTo
          if (redirectTo) {
            // Session cookie changed: hard navigation, not router.push.
            window.location.href = redirectTo
          }
        },
      )
    })
  }

  const endSession = (id: string) => {
    const fd = new FormData()
    fd.set('impersonationId', id)
    startTransition(async () => {
      await runAction(
        () => endImpersonationFromTenant(fd),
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
        eyebrow="Platform · Tenant"
        title={tenant.name}
        description={`${tenant.slug}${tenant.domain ? ` · ${tenant.domain}` : ''} — ${tenant.status === 'SUSPENDED' ? 'suspended' : tenant.status.toLowerCase()} since ${formatDateTime(tenant.createdAt)}.`}
      />

      {tenant.isDemo ? (
        <GlassCard className="flex flex-wrap items-start justify-between gap-3 border-neutral-500 p-4">
          <div>
            <p className="text-sm font-medium">Demo college — example data only</p>
            <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
              Names, students and records here are fake (@demo.example). Reset wipes this
              tenant&apos;s data and reseeds the example set; demo logins keep working. Reset is
              refused for real colleges.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={isPending}
            onClick={() => setResetOpen(true)}
          >
            Reset demo data
          </Button>
          <ConfirmDialog
            open={resetOpen}
            onOpenChange={setResetOpen}
            title="Reset the demo college?"
            description="Everything in the demo tenant — structure, attendance, assignments, complaints — is wiped and reseeded with the example data. Demo login accounts are preserved. This cannot touch any real college."
            confirmLabel="Reset demo"
            destructive
            onConfirm={() => {
              const fd = new FormData()
              fd.set('collegeId', tenant.id)
              startTransition(async () => {
                await runAction(
                  () => resetDemoCollege(fd),
                  (res) => {
                    toast.success(res.message)
                    router.refresh()
                  },
                )
              })
            }}
          />
        </GlassCard>
      ) : null}

      {tenant.status === 'SUSPENDED' ? (
        <GlassCard className="flex items-start gap-3 border-neutral-500 p-4">
          <Ban className="mt-0.5 h-5 w-5 shrink-0 text-neutral-500" />
          <p className="text-sm leading-relaxed">
            This college is suspended — read-only for everyone in it. Reason:{' '}
            <span className="font-medium">{tenant.suspensionReason ?? 'not recorded'}</span>
          </p>
        </GlassCard>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Students"
          value={health.usersByRole.STUDENT ?? 0}
          icon={<Users className="h-5 w-5" />}
          hint={studentLimit !== null ? `of ${studentLimit} seats` : 'no seat limit'}
        />
        <StatCard
          label="Faculty"
          value={health.usersByRole.FACULTY ?? 0}
          icon={<GraduationCap className="h-5 w-5" />}
          hint={`${health.usersByRole.HOD ?? 0} HoD · ${health.usersByRole.COLLEGE_ADMIN ?? 0} admins`}
        />
        <StatCard
          label="Storage used"
          value={health.storageUsed}
          icon={<HardDrive className="h-5 w-5" />}
          hint={storageLimitMb !== null ? `of ${storageLimitMb} MB` : 'no storage limit'}
        />
        <StatCard
          label="Failed sign-ins · 7 days"
          value={health.lockoutsLast7Days}
          icon={<ShieldAlert className="h-5 w-5" />}
          hint={`${health.importsLast30Days.reduce((n, i) => n + i.count, 0)} imports in 30 days`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Plan & limits */}
        <GlassCard className="p-6">
          <h2 className="text-lg font-semibold">Plan &amp; limits</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Changing the plan or limits applies immediately and is audited.
          </p>
          <form onSubmit={submitPlan} className="mt-5 space-y-4">
            <input type="hidden" name="collegeId" value={tenant.id} />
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
                <Label htmlFor="studentLimit">Student limit</Label>
                <Input
                  id="studentLimit"
                  name="studentLimit"
                  type="number"
                  min={1}
                  max={100000}
                  defaultValue={studentLimit ?? ''}
                  placeholder="Unlimited"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="storageLimitMb">Storage limit, MB</Label>
                <Input
                  id="storageLimitMb"
                  name="storageLimitMb"
                  type="number"
                  min={1}
                  max={102400}
                  defaultValue={storageLimitMb ?? ''}
                  placeholder="Unlimited"
                />
              </div>
            </div>
            {/* AI companion (Phase 3, C1): kill switch + daily cap.
                The hard caps (20/user/day, 200/college/day) live in
                code; this cap can only lower the college allowance. */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div>
                  <Label htmlFor="aiEnabled">AI companion</Label>
                  <p className="text-muted-foreground text-xs">
                    Kill switch for this college. Off = companion unavailable to everyone here.
                  </p>
                </div>
                <Switch id="aiEnabled" checked={aiEnabled} onCheckedChange={setAiEnabled} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="aiDailyCap">AI requests per day (college)</Label>
                <Input
                  id="aiDailyCap"
                  name="aiDailyCap"
                  type="number"
                  min={0}
                  max={200}
                  required
                  defaultValue={tenant.subscription?.aiDailyCap ?? 100}
                />
                <p className="text-muted-foreground text-xs">
                  Hard maximum 200/day in code; per user 20/day. Free tier only — cost $0.
                </p>
              </div>
            </div>
            <Button type="submit" size="sm" disabled={isPending}>
              {isPending ? 'Saving…' : 'Save plan'}
            </Button>
          </form>

          {/* Suspend / reactivate */}
          <div className="mt-6 border-t pt-5">
            {tenant.status === 'SUSPENDED' ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" disabled={isPending} onClick={reactivate}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Reactivate college
                </Button>
                <p className="text-muted-foreground text-xs">
                  Sign-ins resume immediately for everyone in the college.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <Label htmlFor="suspendReason">Suspend college (read-only)</Label>
                <Textarea
                  id="suspendReason"
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="Reason — shown to the college's admins and recorded in the audit log"
                  rows={2}
                />
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={isPending || suspendReason.trim().length < 3}
                  onClick={suspend}
                >
                  <Ban className="mr-1.5 h-4 w-4" /> Suspend college
                </Button>
              </div>
            )}
          </div>
        </GlassCard>

        {/* White-labelling / email domain (E3) */}
        <GlassCard className="p-6">
          <h2 className="text-lg font-semibold">White-labelling</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Product name: {tenant.branding.productName ?? 'College Companion (default)'}. Email
            from: {tenant.branding.emailFrom ?? 'not set by the college'}.
          </p>
          <div className="mt-4 flex items-start gap-3">
            <Switch
              id="emailDomainVerified"
              checked={emailVerified}
              onCheckedChange={toggleEmailVerified}
              disabled={isPending || !tenant.branding.emailFrom}
            />
            <div className="grid gap-1">
              <Label htmlFor="emailDomainVerified">Email domain verified</Label>
              <p className="text-muted-foreground text-xs leading-relaxed">
                Switch on only after the college domain&apos;s SPF/DKIM records verify in Resend.
                Until then invites and notifications use the platform sender. Changing the
                email-from address resets this automatically.
              </p>
            </div>
          </div>
        </GlassCard>

        {/* Impersonation */}
        <GlassCard className="p-6">
          <h2 className="text-lg font-semibold">Support session</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Sign in as a college user for at most {MAX_IMPERSONATION_MINUTES} minutes. The session
            runs as their identity, is bannered, audited, and the college admins are notified.
          </p>
          {activeSession ? (
            <div className="border-foreground bg-muted mt-5 space-y-3 rounded-lg border p-4">
              <p className="text-sm">
                Active session: <span className="font-medium">{activeSession.targetName}</span> —{' '}
                {activeSession.targetEmail} — ends{' '}
                <span className="font-medium">{formatDateTime(activeSession.expiresAt)}</span>
              </p>
              <Button
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() => endSession(activeSession.id)}
              >
                End session
              </Button>
            </div>
          ) : (
            <form onSubmit={startSession} className="mt-5 space-y-4">
              <input type="hidden" name="collegeId" value={tenant.id} />
              <div className="grid gap-1.5">
                <Label htmlFor="targetUserId">Impersonate user</Label>
                <Select
                  value={impUserId}
                  onValueChange={(v) => setImpUserId(v ?? '')}
                  items={users.map((u) => ({
                    value: u.id,
                    label: `${u.name} — ${u.email}`,
                  }))}
                >
                  <SelectTrigger id="targetUserId">
                    <SelectValue placeholder="Choose a user in this college" />
                  </SelectTrigger>
                  <SelectContent>
                    {users.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name} — {u.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="reason">Reason</Label>
                <Textarea
                  id="reason"
                  name="reason"
                  required
                  minLength={10}
                  value={impReason}
                  onChange={(e) => setImpReason(e.target.value)}
                  placeholder="Why is this support session needed? At least 10 characters."
                  rows={2}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="durationMinutes">Duration</Label>
                <Select
                  value={impDuration}
                  onValueChange={(v) => setImpDuration(v ?? '30')}
                  items={{
                    '10': '10 minutes',
                    '15': '15 minutes',
                    '30': '30 minutes (maximum)',
                  }}
                >
                  <SelectTrigger id="durationMinutes">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">10 minutes</SelectItem>
                    <SelectItem value="15">15 minutes</SelectItem>
                    <SelectItem value="30">30 minutes (maximum)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <input type="hidden" name="targetUserId" value={impUserId} />
              <Button type="submit" size="sm" disabled={isPending || !impUserId}>
                <ShieldAlert className="mr-1.5 h-4 w-4" /> Start support session
              </Button>
            </form>
          )}

          {/* Recent sessions */}
          {sessions.length > 0 ? (
            <div className="mt-6 border-t pt-5">
              <h3 className="text-sm font-semibold">Recent sessions</h3>
              <ul className="mt-3 space-y-3">
                {sessions.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant="outline" className={cn(sessionStyle[s.status])}>
                      {s.status}
                    </Badge>
                    <span className="font-medium">{s.targetName}</span>
                    <span className="text-muted-foreground">
                      by {s.superAdminName} · {formatDateTime(s.startedAt)} · {s.reason}
                    </span>
                    {s.status === 'ACTIVE' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isPending}
                        onClick={() => endSession(s.id)}
                      >
                        End
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </GlassCard>
      </div>

      {/* AI usage — measured from AiRequestLog (Phase 3, C1) */}
      <GlassCard className="p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Sparkles className="h-5 w-5" /> AI companion usage
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Free tier only, capped in code (20/user/day, 200/college/day) — cost $0. Requests count
          every attempt, including cap and kill-switch refusals.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div>
            <p className="text-2xl font-semibold">{tenant.aiUsage.today}</p>
            <p className="text-muted-foreground text-xs">
              requests today · {tenant.aiUsage.todayAnswered} answered
            </p>
          </div>
          <div>
            <p className="text-2xl font-semibold">{tenant.aiUsage.last30Days}</p>
            <p className="text-muted-foreground text-xs">
              requests in 30 days · {tenant.aiUsage.last30Answered} answered
            </p>
          </div>
          <div>
            <p className="text-2xl font-semibold">
              {tenant.aiUsage.requestsPerActiveStudent30Days ?? '—'}
            </p>
            <p className="text-muted-foreground text-xs">
              requests per active student (30 days) · {tenant.aiUsage.activeUsers30Days} users
            </p>
          </div>
          <div>
            <p className="text-2xl font-semibold">$0</p>
            <p className="text-muted-foreground text-xs">
              cost (free tier) · {tenant.aiUsage.promptTokens30Days} prompt +{' '}
              {tenant.aiUsage.completionTokens30Days} completion tokens in 30 days
            </p>
          </div>
        </div>
      </GlassCard>

      {/* Invoices (E1): issue, record manual payment, void */}
      <GlassCard className="overflow-hidden">
        <div className="p-6 pb-3">
          <h2 className="text-lg font-semibold">Invoices</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Flat yearly plan price + 18% GST. Recording a payment activates the plan for a year.
          </p>
          <form onSubmit={issueInvoice} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="invoicePlan">Plan</Label>
              <Select
                value={invoicePlan}
                onValueChange={(v) => setInvoicePlan(v as (typeof PLANS)[number])}
                items={PLANS.map((p) => ({ value: p, label: p }))}
              >
                <SelectTrigger id="invoicePlan" className="w-32">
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
            <div className="space-y-1">
              <Label htmlFor="invoiceStudents">Students (optional)</Label>
              <Input
                id="invoiceStudents"
                name="studentCount"
                type="number"
                min={1}
                className="w-36"
              />
            </div>
            <Button type="submit" disabled={isPending}>
              Issue invoice
            </Button>
          </form>
        </div>
        {tenant.invoices.length === 0 ? (
          <p className="p-6 pt-0 text-sm">No invoices yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs tracking-wide uppercase">
                  <th className="px-6 py-3 font-medium">Invoice</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                  <th className="px-6 py-3 text-right font-medium">Amount</th>
                  <th className="px-6 py-3 text-right font-medium">GST</th>
                  <th className="px-6 py-3 font-medium">Issued</th>
                  <th className="px-6 py-3 font-medium">Paid</th>
                  <th className="px-6 py-3 font-medium"> </th>
                </tr>
              </thead>
              <tbody>
                {tenant.invoices.map((inv) => (
                  <tr key={inv.id} className="border-b last:border-0">
                    <td className="px-6 py-3 font-mono text-xs">{inv.invoiceNumber}</td>
                    <td className="px-6 py-3">{inv.status}</td>
                    <td className="px-6 py-3 text-right">{formatMoney(inv.amountPaise)}</td>
                    <td className="px-6 py-3 text-right">{formatMoney(inv.gstAmountPaise)}</td>
                    <td className="px-6 py-3">{formatDateTime(inv.issuedAt)}</td>
                    <td className="px-6 py-3">{inv.paidAt ? formatDateTime(inv.paidAt) : '—'}</td>
                    <td className="px-6 py-3">
                      {inv.status !== 'PAID' && inv.status !== 'VOID' ? (
                        <span className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => invoiceAction(recordManualPayment, inv.id)}
                          >
                            Record payment
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isPending}
                            onClick={() => invoiceAction(voidInvoice, inv.id)}
                          >
                            Void
                          </Button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  )
}
