'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { updateCollegeSettings } from '@/lib/actions/admin-settings'
import type {
  AdminSettingsData,
  COMPLAINT_CATEGORY_OPTIONS,
  NOTIFICATION_EVENT_OPTIONS,
} from '@/lib/admin-settings'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/shared/glass-card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

// Settings form (Phase 2, A5). One form for the whole panel, one
// save button; the action diffs against the stored values and audits
// only the changed keys. Numbers are kept as strings in state so an
// empty field stays empty while typing (the server refuses a blank
// number with the field named) instead of snapping to 0.
//
// The label lists arrive as props from the server page — the form
// cannot import them itself (src/lib/admin-settings.ts is
// server-only). The colour picker needs a "touched" flag: an
// untouched picker shows the theme default, and submitting that
// default must NOT pin a colour the admin never chose.

const HEX_6 = /^#[0-9a-fA-F]{6}$/
const THEME_DEFAULT_COLOR = '#2563eb'

/** The quota module is server-only, so the client formats locally
 * (same spelling as the quota check's message). */
function formatMB(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

type CategoryValue = (typeof COMPLAINT_CATEGORY_OPTIONS)[number]['value']
type EventKey = (typeof NOTIFICATION_EVENT_OPTIONS)[number]['key']

type SettingsFormState = {
  name: string
  removeLogo: boolean
  primaryColor: string
  colorTouched: boolean
  attendanceThreshold: string
  gradingScale: string
  lateGraceHours: string
  resubmissionMaxCount: string
  attendanceEditWindowHours: string
  attendanceLockHours: string
  storageQuotaMB: string
  sla: Record<CategoryValue, string>
  categories: Record<CategoryValue, boolean>
  events: Record<EventKey, boolean>
  quietStart: string
  quietEnd: string
  digest: boolean
  productName: string
  supportEmail: string
  hidePoweredBy: boolean
  emailFrom: string
}

function Section({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <GlassCard className="p-6">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      <p className="text-muted-foreground mt-1 text-sm leading-relaxed">{description}</p>
      <div className="mt-5 space-y-4">{children}</div>
    </GlassCard>
  )
}

export default function SettingsForm({
  data,
  categoryOptions,
  eventOptions,
}: {
  data: AdminSettingsData
  categoryOptions: typeof COMPLAINT_CATEGORY_OPTIONS
  eventOptions: typeof NOTIFICATION_EVENT_OPTIONS
}) {
  const router = useRouter()
  const readOnly = data.readOnly
  const [loading, setLoading] = React.useState(false)
  const [logoFileName, setLogoFileName] = React.useState<string | null>(null)
  const logoRef = React.useRef<HTMLInputElement>(null)

  const [state, setState] = React.useState<SettingsFormState>(() => ({
    name: data.college.name,
    removeLogo: false,
    primaryColor: data.college.primaryColor ?? '',
    colorTouched: false,
    attendanceThreshold: String(data.college.attendanceThreshold),
    gradingScale: data.college.gradingScale,
    lateGraceHours: String(data.settings.lateGraceHours),
    resubmissionMaxCount: String(data.settings.resubmissionMaxCount),
    attendanceEditWindowHours: String(data.settings.attendanceEditWindowHours),
    attendanceLockHours: String(data.settings.attendanceLockHours),
    storageQuotaMB: String(Math.round(data.settings.storageQuotaBytes / (1024 * 1024))),
    sla: Object.fromEntries(
      categoryOptions.map((c) => [c.value, String(data.settings.complaintSlaHours[c.value])]),
    ) as Record<CategoryValue, string>,
    categories: Object.fromEntries(
      categoryOptions.map((c) => [
        c.value,
        data.settings.complaintCategoriesEnabled.includes(c.value),
      ]),
    ) as Record<CategoryValue, boolean>,
    events: Object.fromEntries(
      eventOptions.map((e) => [e.key, data.settings.notificationDefaults.events[e.key]]),
    ) as Record<EventKey, boolean>,
    quietStart: data.settings.notificationDefaults.quietHours?.start ?? '',
    quietEnd: data.settings.notificationDefaults.quietHours?.end ?? '',
    digest: data.settings.notificationDefaults.digest,
    productName: data.settings.branding.productName ?? '',
    supportEmail: data.settings.branding.supportEmail ?? '',
    hidePoweredBy: data.settings.branding.hidePoweredBy,
    emailFrom: data.settings.branding.emailFrom ?? '',
  }))

  const set = <K extends keyof SettingsFormState>(key: K, value: SettingsFormState[K]) =>
    setState((s) => ({ ...s, [key]: value }))

  // At-risk preview: a student is at risk when ANY subject pct is
  // below the threshold, so the count for a threshold T is the number
  // of per-student minimum pcts below T. The list comes from the
  // server (active term, scoped to the viewer's department for HoD).
  const previewThreshold = Number(state.attendanceThreshold)
  const previewCount = Number.isNaN(previewThreshold)
    ? null
    : data.atRiskMinPcts.filter((p) => p < previewThreshold).length
  const currentCount = data.atRiskMinPcts.filter((p) => p < data.college.attendanceThreshold).length
  const scopeLabel =
    readOnly && data.viewerDepartmentName
      ? `your department (${data.viewerDepartmentName})`
      : 'the college'

  const enabledCategoryCount = categoryOptions.filter((c) => state.categories[c.value]).length
  const colorValid = state.primaryColor === '' || HEX_6.test(state.primaryColor)

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const formData = new FormData()
      formData.set('name', state.name)
      formData.set('removeLogo', state.removeLogo ? 'on' : 'off')
      formData.set('primaryColor', state.primaryColor)
      formData.set('primaryColorTouched', state.colorTouched ? '1' : '0')
      formData.set('attendanceThreshold', state.attendanceThreshold)
      formData.set('gradingScale', state.gradingScale)
      formData.set('lateGraceHours', state.lateGraceHours)
      formData.set('resubmissionMaxCount', state.resubmissionMaxCount)
      formData.set('attendanceEditWindowHours', state.attendanceEditWindowHours)
      formData.set('attendanceLockHours', state.attendanceLockHours)
      formData.set('storageQuotaMB', state.storageQuotaMB)
      for (const c of categoryOptions) {
        formData.set(`sla-${c.value}`, state.sla[c.value])
        formData.set(`cat-${c.value}`, state.categories[c.value] ? 'on' : 'off')
      }
      for (const ev of eventOptions) {
        formData.set(`evt-${ev.key}`, state.events[ev.key] ? 'on' : 'off')
      }
      formData.set('quietHoursStart', state.quietStart)
      formData.set('quietHoursEnd', state.quietEnd)
      formData.set('digest', state.digest ? 'on' : 'off')
      formData.set('productName', state.productName)
      formData.set('supportEmail', state.supportEmail)
      formData.set('hidePoweredBy', state.hidePoweredBy ? 'on' : 'off')
      formData.set('emailFrom', state.emailFrom)
      const logoFile = logoRef.current?.files?.[0]
      if (logoFile) formData.set('logo', logoFile)

      const result = await updateCollegeSettings(formData)
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success(result.message)
      // Clear one-shot controls so a second save cannot repeat them:
      // the remove tick would delete the logo just uploaded, and the
      // file input would re-upload the same file.
      setState((s) => ({ ...s, removeLogo: false, colorTouched: false }))
      setLogoFileName(null)
      if (logoRef.current) logoRef.current.value = ''
      router.refresh()
    } catch {
      toast.error('Something went wrong — try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-3xl space-y-6">
      {readOnly ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            You are viewing settings read-only
            {data.viewerDepartmentName ? ` for ${data.viewerDepartmentName}` : ''}. Only a college
            admin can change them.
          </p>
        </GlassCard>
      ) : null}

      <Section
        title="College"
        description="Name, logo and primary colour. The logo and name appear in the sidebar; the colour is applied to accent elements across the app."
      >
        <div className="grid gap-1.5">
          <Label htmlFor="college-name">College name</Label>
          <Input
            id="college-name"
            value={state.name}
            onChange={(e) => set('name', e.target.value)}
            disabled={readOnly}
            required
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="college-logo">Logo</Label>
          {data.college.logoUrl ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/api/college/logo"
                alt={`${data.college.name} logo`}
                className="border-border h-12 w-12 rounded-xl border object-cover"
              />
              <p className="text-muted-foreground text-xs leading-relaxed">
                Current logo, as shown in the sidebar. Upload a new file to replace it.
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground text-xs leading-relaxed">
              No logo uploaded yet — the sidebar shows the graduation-cap icon instead.
            </p>
          )}
          <Input
            id="college-logo"
            ref={logoRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={readOnly}
            onChange={(e) => setLogoFileName(e.target.files?.[0]?.name ?? null)}
          />
          <p className="text-muted-foreground text-xs">
            PNG, JPEG or WebP, up to 10 MB.
            {logoFileName ? ` Selected: ${logoFileName}.` : ''}
          </p>
          {data.college.logoUrl ? (
            <div className="flex items-center gap-2 pt-1">
              <Switch
                checked={state.removeLogo}
                onCheckedChange={(v) => set('removeLogo', v)}
                disabled={readOnly || logoFileName !== null}
              />
              <Label>Remove the current logo</Label>
            </div>
          ) : null}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="primary-color-text">Primary colour</Label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label="Primary colour picker"
              value={HEX_6.test(state.primaryColor) ? state.primaryColor : THEME_DEFAULT_COLOR}
              onChange={(e) => {
                set('primaryColor', e.target.value)
                set('colorTouched', true)
              }}
              disabled={readOnly}
              className="border-input h-10 w-14 cursor-pointer rounded-lg border bg-transparent disabled:cursor-not-allowed disabled:opacity-50"
            />
            <Input
              id="primary-color-text"
              value={state.primaryColor}
              placeholder="Theme default"
              onChange={(e) => {
                set('primaryColor', e.target.value.trim())
                set('colorTouched', true)
              }}
              disabled={readOnly}
              className="w-36 font-mono"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={readOnly || state.primaryColor === ''}
              onClick={() => {
                set('primaryColor', '')
                set('colorTouched', true)
              }}
            >
              Reset to default
            </Button>
          </div>
          {!colorValid ? (
            <p className="text-destructive text-xs">Enter a hex colour like #1D4ED8.</p>
          ) : (
            <p className="text-muted-foreground text-xs">
              Applied to accent elements (buttons, links, highlights). It does not retheme the whole
              app.
            </p>
          )}
        </div>
      </Section>

      <Section
        title="White-labelling"
        description="How the product presents itself to your students and staff. Leave a field empty to use the College Companion default."
      >
        <div className="grid gap-1.5">
          <Label htmlFor="product-name">Product name</Label>
          <Input
            id="product-name"
            value={state.productName}
            onChange={(e) => set('productName', e.target.value)}
            disabled={readOnly}
            placeholder="College Companion"
            maxLength={60}
            className="max-w-sm"
          />
          <p className="text-muted-foreground text-xs">
            Shown in the sidebar, footer and notification emails instead of College Companion.
          </p>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="support-email">Support email</Label>
          <Input
            id="support-email"
            type="email"
            value={state.supportEmail}
            onChange={(e) => set('supportEmail', e.target.value)}
            disabled={readOnly}
            placeholder="support@yourcollege.edu.in"
            className="max-w-sm"
          />
          <p className="text-muted-foreground text-xs">
            Where your students and staff write for help. Shown in the footer and legal pages.
          </p>
        </div>

        <div className="flex items-start gap-3">
          <Switch
            id="hide-powered-by"
            checked={state.hidePoweredBy}
            onCheckedChange={(v) => set('hidePoweredBy', v)}
            disabled={readOnly || !data.canHidePoweredBy}
          />
          <div className="grid gap-1">
            <Label htmlFor="hide-powered-by">Hide “Powered by College Companion”</Label>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {data.canHidePoweredBy
                ? 'Your plan includes white-labelling, so the footer credit can be removed.'
                : 'Available on the Pro plan. Core and Plus colleges keep the footer credit.'}
            </p>
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="email-from">Send email from</Label>
          <Input
            id="email-from"
            value={state.emailFrom}
            onChange={(e) => set('emailFrom', e.target.value)}
            disabled={readOnly}
            placeholder="noreply@yourcollege.edu.in"
            className="max-w-sm"
          />
          <p className="text-muted-foreground text-xs leading-relaxed">
            {data.settings.branding.emailDomainVerified
              ? 'Your domain is verified — invites and notifications are sent from this address.'
              : 'Not active yet: emails still come from the platform sender until your domain is verified (SPF/DKIM in Resend) and switched on by the platform team. Changing this address resets verification.'}
          </p>
        </div>
      </Section>

      <Section
        title="Academic"
        description="Attendance and grading policy. At-risk flags are computed live from the threshold, so changing it takes effect on every attendance page immediately."
      >
        <div className="grid gap-1.5">
          <Label htmlFor="attendance-threshold">Attendance threshold (%)</Label>
          <Input
            id="attendance-threshold"
            type="number"
            min={0}
            max={100}
            step={1}
            value={state.attendanceThreshold}
            onChange={(e) => set('attendanceThreshold', e.target.value)}
            disabled={readOnly}
            className="w-32"
          />
          {data.activeTerm ? (
            <p className="text-muted-foreground text-xs leading-relaxed">
              Currently {data.college.attendanceThreshold}% — {currentCount} student
              {currentCount === 1 ? '' : 's'} at risk in {scopeLabel} ({data.activeTerm.name}).
              {previewCount !== null && previewThreshold !== data.college.attendanceThreshold
                ? ` At ${previewThreshold}%, ${previewCount} would be at risk.`
                : ''}
            </p>
          ) : (
            <p className="text-muted-foreground text-xs leading-relaxed">
              There is no active term yet, so there is no attendance to preview.
            </p>
          )}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="grading-scale">Grading scale</Label>
          <Select
            value={state.gradingScale}
            onValueChange={(v) => set('gradingScale', v ?? 'CGPA_10')}
            items={[{ value: 'CGPA_10', label: 'CGPA 10-point scale' }]}
          >
            <SelectTrigger id="grading-scale" disabled={readOnly}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="CGPA_10">CGPA 10-point scale</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-muted-foreground text-xs">
            More grading scales arrive in Phase 4 — the 10-point scale is the only one that changes
            how grades are computed.
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="late-grace-hours">Late grace (hours)</Label>
            <Input
              id="late-grace-hours"
              type="number"
              min={0}
              max={168}
              step={1}
              value={state.lateGraceHours}
              onChange={(e) => set('lateGraceHours', e.target.value)}
              disabled={readOnly}
            />
            <p className="text-muted-foreground text-xs">
              Hours after a deadline during which a submission is still on time.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="resubmission-max">Resubmission limit</Label>
            <Input
              id="resubmission-max"
              type="number"
              min={0}
              step={1}
              value={state.resubmissionMaxCount}
              onChange={(e) => set('resubmissionMaxCount', e.target.value)}
              disabled={readOnly}
            />
            <p className="text-muted-foreground text-xs">
              Max resubmissions per assignment; 0 means unlimited while the assignment allows
              resubmission.
            </p>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="attendance-edit-window">Attendance edit window (hours)</Label>
            <Input
              id="attendance-edit-window"
              type="number"
              min={0}
              max={720}
              step={1}
              value={state.attendanceEditWindowHours}
              onChange={(e) => set('attendanceEditWindowHours', e.target.value)}
              disabled={readOnly}
            />
            <p className="text-muted-foreground text-xs">
              Hours after a lecture during which the marking faculty member may correct a record,
              with a reason.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="attendance-lock">Attendance lock (hours)</Label>
            <Input
              id="attendance-lock"
              type="number"
              min={0}
              max={720}
              step={1}
              value={state.attendanceLockHours}
              onChange={(e) => set('attendanceLockHours', e.target.value)}
              disabled={readOnly}
            />
            <p className="text-muted-foreground text-xs">
              Hours after a lecture after which no edit is possible at all — the lock is absolute,
              with no admin override.
            </p>
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="storage-quota">File storage quota (MB)</Label>
          <Input
            id="storage-quota"
            type="number"
            min={0}
            max={1024}
            step={1}
            value={state.storageQuotaMB}
            onChange={(e) => set('storageQuotaMB', e.target.value)}
            disabled={readOnly}
            className="w-32"
          />
          <p className="text-muted-foreground text-xs">
            Currently using {formatMB(data.storageUsedBytes)} of file storage.
          </p>
        </div>
      </Section>

      <Section
        title="Complaints"
        description="Which categories students may file under, and how long staff have to resolve each one. Disabling a category rejects new filings under it; at least one category must stay open."
      >
        <div className="space-y-3">
          {categoryOptions.map((c) => {
            const isLastEnabled = enabledCategoryCount === 1 && state.categories[c.value]
            return (
              <div key={c.value} className="flex flex-wrap items-center gap-3">
                <Switch
                  checked={state.categories[c.value]}
                  onCheckedChange={(v) =>
                    setState((s) => ({ ...s, categories: { ...s.categories, [c.value]: v } }))
                  }
                  disabled={readOnly || isLastEnabled}
                  aria-label={`${c.label} complaints open`}
                />
                <span className="w-32 text-sm font-medium">{c.label}</span>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    max={720}
                    step={1}
                    value={state.sla[c.value]}
                    onChange={(e) =>
                      setState((s) => ({ ...s, sla: { ...s.sla, [c.value]: e.target.value } }))
                    }
                    disabled={readOnly || !state.categories[c.value]}
                    aria-label={`SLA hours for ${c.label}`}
                    className="w-24"
                  />
                  <span className="text-muted-foreground text-xs">hours to resolve</span>
                </div>
              </div>
            )
          })}
        </div>
        {enabledCategoryCount === 1 ? (
          <p className="text-muted-foreground text-xs">
            One category must stay open — the last enabled category cannot be switched off.
          </p>
        ) : null}
      </Section>

      <Section
        title="Notifications"
        description="Which events generate in-app notifications. Switching an event off stops those notifications from being created."
      >
        <div className="space-y-4">
          {eventOptions.map((ev) => (
            <div key={ev.key} className="flex items-start gap-3">
              <Switch
                checked={state.events[ev.key]}
                onCheckedChange={(v) =>
                  setState((s) => ({ ...s, events: { ...s.events, [ev.key]: v } }))
                }
                disabled={readOnly}
                aria-label={ev.label}
                className="mt-0.5"
              />
              <div>
                <p className="text-sm font-medium">{ev.label}</p>
                <p className="text-muted-foreground text-xs leading-relaxed">{ev.description}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-1.5">
          <Label>Quiet hours</Label>
          <div className="flex items-center gap-2">
            <Input
              type="time"
              value={state.quietStart}
              onChange={(e) => set('quietStart', e.target.value)}
              disabled={readOnly}
              aria-label="Quiet hours start"
              className="w-32"
            />
            <span className="text-muted-foreground text-sm">to</span>
            <Input
              type="time"
              value={state.quietEnd}
              onChange={(e) => set('quietEnd', e.target.value)}
              disabled={readOnly}
              aria-label="Quiet hours end"
              className="w-32"
            />
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Leave both empty for no quiet hours. Quiet hours and the digest are stored now and take
            effect when email and push notifications arrive in Phase 3 — they change nothing in-app
            yet.
          </p>
        </div>

        <div className="flex items-start gap-3">
          <Switch
            checked={state.digest}
            onCheckedChange={(v) => set('digest', v)}
            disabled={readOnly}
            aria-label="Daily digest"
            className="mt-0.5"
          />
          <div>
            <p className="text-sm font-medium">Daily digest</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              One daily summary instead of one notification per event. Stored now; sending starts
              with email delivery in Phase 3.
            </p>
          </div>
        </div>
      </Section>

      <Section
        title="Terms"
        description="Term dates are edited in Structure, not here — this panel only shows the active term."
      >
        {data.activeTerm ? (
          <p className="text-sm leading-relaxed">
            Active term: <span className="font-medium">{data.activeTerm.name}</span> —{' '}
            {formatDate(data.activeTerm.startDate)} to {formatDate(data.activeTerm.endDate)}.
          </p>
        ) : (
          <p className="text-sm leading-relaxed">There is no active term yet.</p>
        )}
        <Link href="/admin/structure" className="text-primary text-sm font-medium hover:underline">
          Edit terms in Structure →
        </Link>
      </Section>

      {readOnly ? null : (
        <Button type="submit" disabled={loading} size="lg">
          {loading ? 'Saving…' : 'Save settings'}
        </Button>
      )}
    </form>
  )
}
