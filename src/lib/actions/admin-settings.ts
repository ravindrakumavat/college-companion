'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import type { Prisma } from '@prisma/client'

import { impersonationMarker, requireCollegeAdmin } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import {
  getCollegeSettings,
  NOTIFICATION_EVENT_KEYS,
  type NotificationEventKey,
} from '@/lib/college-settings'
import { prisma } from '@/lib/prisma'
import {
  deleteBlobBestEffort,
  FILE_LIMITS,
  getFileStorage,
  StorageNotConfiguredError,
  validateUploadContent,
} from '@/lib/files/storage'
import { fileFrom } from '@/lib/form-data'
import { COMPLAINT_CATEGORY_OPTIONS } from '@/lib/admin-settings'
import { isValidEmailFrom } from '@/lib/branding'
import { featureAllowed, upgradeMessage } from '@/lib/plans'
import { getSubscriptionState } from '@/lib/subscription'
import type { ActionResult } from '@/lib/action-result'
import { bestEffort } from '@/lib/action-result'

// Admin settings Server Action (Phase 2, A5). One action saves the
// whole panel; the form always submits every section, so the action
// diffs the submitted values against the stored ones and writes ONE
// SETTINGS_CHANGED audit entry carrying only the changed keys (never
// the whole settings blob). A save with no changes writes nothing
// and answers "Nothing changed."
//
// Auth checks stay OUTSIDE the try (requireCollegeAdmin throws for a
// non-admin); the post-auth body is wrapped in try/catch per the
// { ok, message } contract. The logo upload happens BEFORE the
// database write, so a failed upload never leaves a logoUrl pointing
// at nothing; the old logo blob is deleted best-effort AFTER the
// write lands (a failed delete only orphans bytes, never breaks the
// save). The audit is bestEffort — it must never flip a landed
// settings write into a failure.

const CATEGORIES = COMPLAINT_CATEGORY_OPTIONS.map((o) => o.value)

const categoryEnum = z.enum(['HOSTEL', 'ACADEMIC', 'INFRASTRUCTURE', 'MESS', 'OTHER'])

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/** Whole-number field with a message that names the field (the spec
 * requires refusals to name the field). NaN — from an empty or
 * non-numeric input — fails the number check with the same message. */
function intField(label: string, min: number, max?: number) {
  let schema = z
    .number({ error: `${label} must be a whole number.` })
    .int(`${label} must be a whole number.`)
    .min(min, `${label} must be at least ${min}.`)
  if (max !== undefined) schema = schema.max(max, `${label} must be at most ${max}.`)
  return schema
}

const settingsFormSchema = z.object({
  name: z
    .string({ error: 'College name must be text.' })
    .trim()
    .min(1, 'College name cannot be empty.')
    .max(200, 'College name must be at most 200 characters.'),
  removeLogo: z.boolean(),
  attendanceThreshold: intField('Attendance threshold', 0, 100),
  gradingScale: z.literal('CGPA_10', {
    error: 'Grading scale must be CGPA_10 — other scales arrive in Phase 4.',
  }),
  lateGraceHours: intField('Late grace hours', 0, 168),
  // No upper bound: a large number is a count limit, not a resource
  // limit — it only caps how many times a student may resubmit, and
  // a huge value just behaves like unlimited. Capping it would invent
  // a policy the spec does not ask for.
  resubmissionMaxCount: intField('Resubmission limit', 0),
  attendanceEditWindowHours: intField('Attendance edit window', 0, 720),
  attendanceLockHours: intField('Attendance lock', 0, 720),
  // Capped at 1024 (the 1 GB Blob store size): a forged huge quota
  // would otherwise effectively disable the quota.
  storageQuotaMB: intField('Storage quota', 0, 1024),
  complaintSlaHours: z.object({
    HOSTEL: intField('SLA hours (Hostel)', 1, 720),
    ACADEMIC: intField('SLA hours (Academic)', 1, 720),
    INFRASTRUCTURE: intField('SLA hours (Infrastructure)', 1, 720),
    MESS: intField('SLA hours (Mess)', 1, 720),
    OTHER: intField('SLA hours (Other)', 1, 720),
  }),
  complaintCategoriesEnabled: z
    .array(categoryEnum)
    .min(1, 'At least one complaint category must stay open — students need somewhere to file.'),
  notificationDefaults: z.object({
    events: z.object({
      assignmentPosted: z.boolean(),
      gradeReleased: z.boolean(),
      complaintUpdated: z.boolean(),
      announcement: z.boolean(),
      attendanceAtRisk: z.boolean(),
    }),
    quietHours: z
      .object({
        start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Quiet hours must be HH:MM.'),
        end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Quiet hours must be HH:MM.'),
      })
      .nullable(),
    digest: z.boolean(),
  }),
})

/** A form number: empty / missing / non-numeric becomes NaN so the
 * Zod number check refuses it instead of silently reading 0. */
function formNumber(formData: FormData, key: string): number {
  const raw = formData.get(key)
  if (typeof raw !== 'string' || raw.trim() === '') return Number.NaN
  const n = Number(raw)
  return Number.isNaN(n) ? Number.NaN : n
}

function formString(formData: FormData, key: string): string {
  const raw = formData.get(key)
  return typeof raw === 'string' ? raw.trim() : ''
}

/** Audit values: the changed-keys maps hold only JSON-safe scalars,
 * the enabled-categories array, and the quiet-hours object. */
type AuditValue = string | number | boolean | string[] | { start: string; end: string } | null

export async function updateCollegeSettings(formData: FormData): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'Only a college admin can change settings.' }
  const collegeId = admin.collegeId
  try {
    // Quiet hours are both-or-neither; checked before the schema so
    // the refusal names the pair instead of a regex failure on one
    // side. Empty on both sides means no quiet hours (null).
    const quietStart = formString(formData, 'quietHoursStart')
    const quietEnd = formString(formData, 'quietHoursEnd')
    if ((quietStart === '') !== (quietEnd === '')) {
      return { ok: false, message: 'Set both quiet-hours times, or clear both.' }
    }

    const parsed = settingsFormSchema.safeParse({
      name: formData.get('name'),
      removeLogo: formData.get('removeLogo') === 'on',
      attendanceThreshold: formNumber(formData, 'attendanceThreshold'),
      gradingScale: formData.get('gradingScale'),
      lateGraceHours: formNumber(formData, 'lateGraceHours'),
      resubmissionMaxCount: formNumber(formData, 'resubmissionMaxCount'),
      attendanceEditWindowHours: formNumber(formData, 'attendanceEditWindowHours'),
      attendanceLockHours: formNumber(formData, 'attendanceLockHours'),
      storageQuotaMB: formNumber(formData, 'storageQuotaMB'),
      complaintSlaHours: {
        HOSTEL: formNumber(formData, 'sla-HOSTEL'),
        ACADEMIC: formNumber(formData, 'sla-ACADEMIC'),
        INFRASTRUCTURE: formNumber(formData, 'sla-INFRASTRUCTURE'),
        MESS: formNumber(formData, 'sla-MESS'),
        OTHER: formNumber(formData, 'sla-OTHER'),
      },
      complaintCategoriesEnabled: CATEGORIES.filter((c) => formData.get(`cat-${c}`) === 'on'),
      notificationDefaults: {
        events: {
          assignmentPosted: formData.get('evt-assignmentPosted') === 'on',
          gradeReleased: formData.get('evt-gradeReleased') === 'on',
          complaintUpdated: formData.get('evt-complaintUpdated') === 'on',
          announcement: formData.get('evt-announcement') === 'on',
          attendanceAtRisk: formData.get('evt-attendanceAtRisk') === 'on',
        },
        quietHours: quietStart === '' ? null : { start: quietStart, end: quietEnd },
        digest: formData.get('digest') === 'on',
      },
    })
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? 'Those settings look incomplete.',
      }
    }
    const data = parsed.data

    // Primary colour is validated separately: the form only sends a
    // colour when the admin touched the picker (primaryColorTouched).
    // Without that, an untouched picker showing the theme default
    // would pin a colour on the first save and pollute the audit log
    // with a change nobody made. Touched + empty means "reset to the
    // theme default" (clear the stored colour).
    const colorTouched = formData.get('primaryColorTouched') === '1'
    const rawColor = formString(formData, 'primaryColor')
    let nextPrimaryColor: string | null | undefined
    if (colorTouched) {
      if (rawColor === '') nextPrimaryColor = null
      else if (HEX_COLOR.test(rawColor)) nextPrimaryColor = rawColor
      else {
        return { ok: false, message: 'Primary colour must be a hex colour like #1D4ED8.' }
      }
    }

    // White-labelling (E3): product name, support email,
    // hide-powered-by, email-from. Empty = clear to platform
    // default. emailDomainVerified is NEVER read from the form —
    // only the platform sets it after Resend domain verification,
    // and changing emailFrom resets it (new domain, new proof).
    const brandingInput = {
      productName: formString(formData, 'productName') || null,
      supportEmail: formString(formData, 'supportEmail') || null,
      hidePoweredBy: formData.get('hidePoweredBy') === 'on',
      emailFrom: formString(formData, 'emailFrom') || null,
    }
    if (brandingInput.productName && brandingInput.productName.length > 60) {
      return { ok: false, message: 'Product name must be at most 60 characters.' }
    }
    if (
      brandingInput.supportEmail &&
      !z.string().email().safeParse(brandingInput.supportEmail).success
    ) {
      return { ok: false, message: 'Support email must be a valid email address.' }
    }
    if (brandingInput.emailFrom && !isValidEmailFrom(brandingInput.emailFrom)) {
      return {
        ok: false,
        message: 'Email-from must be an address like noreply@yourcollege.edu.in.',
      }
    }

    const previous = await prisma.college.findUnique({
      where: { id: collegeId },
      select: {
        name: true,
        attendanceThreshold: true,
        gradingScale: true,
        logoUrl: true,
        primaryColor: true,
        settings: true,
      },
    })
    if (!previous) return { ok: false, message: 'Your college could not be found.' }
    const prevSettings = await getCollegeSettings(collegeId)

    // Logo upload first (see the header comment). A new file replaces
    // the current logo; the remove tick clears it only when no file
    // was uploaded. Uploading is refused honestly when file storage
    // is not set up — the rest of the save is not attempted, so no
    // partial save can land.
    const logoFile = fileFrom(formData, 'logo')
    let newLogoKey: string | null = null
    if (logoFile) {
      const problem = await validateUploadContent(logoFile, FILE_LIMITS.logoMimeTypes)
      if (problem) return { ok: false, message: problem }
      try {
        const ref = await getFileStorage().upload({
          collegeId,
          ownerId: admin.user.id,
          kind: 'branding',
          fileName: logoFile.name,
          mimeType: logoFile.type || 'image/png',
          sizeBytes: logoFile.size,
          file: logoFile,
        })
        newLogoKey = ref.key
      } catch (error) {
        if (error instanceof StorageNotConfiguredError) {
          return {
            ok: false,
            message: 'File storage is not set up yet — the logo cannot be uploaded.',
          }
        }
        // Any other upload failure: the outer catch would answer the
        // same refusal, so return it directly instead of rethrowing.
        return { ok: false, message: 'Could not save settings — try again.' }
      }
    }

    const nextColumns = {
      name: data.name,
      attendanceThreshold: data.attendanceThreshold,
      gradingScale: data.gradingScale,
      logoUrl: newLogoKey ?? (data.removeLogo ? null : previous.logoUrl),
      // `??` would swallow a deliberate null (the reset case), so
      // test for undefined: null clears the stored colour.
      primaryColor: nextPrimaryColor === undefined ? previous.primaryColor : nextPrimaryColor,
    }

    // Diff against the stored values; `changed` is the audit payload
    // (changed keys only, dotted paths for nested leaves), while
    // columnUpdates / settingsUpdates are what gets written. Settings
    // are merged into the RAW stored JSON key by key — writing back
    // the parsed-with-defaults object would pin every default into
    // the blob for keys the admin never touched. Nested objects merge
    // per-key into the raw stored object too, so a key added inside
    // one by a later slice survives a save from this form.
    const changed: { key: string; from: AuditValue; to: AuditValue }[] = []
    const columnUpdates: Record<string, unknown> = {}
    const settingsUpdates: Record<string, unknown> = {}

    /** The raw stored nested object for one settings key, or {} when
     * it is absent or malformed — the merge base for nested saves. */
    const rawNested = (key: string): Record<string, unknown> => {
      const raw = previous.settings as Record<string, unknown> | null
      const value = raw?.[key]
      return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {}
    }

    for (const key of [
      'name',
      'attendanceThreshold',
      'gradingScale',
      'logoUrl',
      'primaryColor',
    ] as const) {
      if (nextColumns[key] !== previous[key]) {
        changed.push({ key, from: previous[key] ?? null, to: nextColumns[key] ?? null })
        columnUpdates[key] = nextColumns[key]
      }
    }

    const noteScalar = (
      key:
        | 'lateGraceHours'
        | 'resubmissionMaxCount'
        | 'attendanceEditWindowHours'
        | 'attendanceLockHours',
      value: number,
    ) => {
      if (value !== prevSettings[key]) {
        changed.push({ key, from: prevSettings[key], to: value })
        settingsUpdates[key] = value
      }
    }
    noteScalar('lateGraceHours', data.lateGraceHours)
    noteScalar('resubmissionMaxCount', data.resubmissionMaxCount)
    noteScalar('attendanceEditWindowHours', data.attendanceEditWindowHours)
    noteScalar('attendanceLockHours', data.attendanceLockHours)
    const nextQuotaBytes = data.storageQuotaMB * 1024 * 1024
    if (nextQuotaBytes !== prevSettings.storageQuotaBytes) {
      changed.push({
        key: 'storageQuotaBytes',
        from: prevSettings.storageQuotaBytes,
        to: nextQuotaBytes,
      })
      settingsUpdates.storageQuotaBytes = nextQuotaBytes
    }

    let slaChanged = false
    for (const c of CATEGORIES) {
      if (data.complaintSlaHours[c] !== prevSettings.complaintSlaHours[c]) {
        changed.push({
          key: `complaintSlaHours.${c}`,
          from: prevSettings.complaintSlaHours[c],
          to: data.complaintSlaHours[c],
        })
        slaChanged = true
      }
    }
    if (slaChanged) {
      settingsUpdates.complaintSlaHours = {
        ...rawNested('complaintSlaHours'),
        ...data.complaintSlaHours,
      }
    }

    const prevCats = [...prevSettings.complaintCategoriesEnabled].sort(
      (a, b) => CATEGORIES.indexOf(a) - CATEGORIES.indexOf(b),
    )
    if (JSON.stringify(prevCats) !== JSON.stringify(data.complaintCategoriesEnabled)) {
      changed.push({
        key: 'complaintCategoriesEnabled',
        from: [...prevCats],
        to: [...data.complaintCategoriesEnabled],
      })
      settingsUpdates.complaintCategoriesEnabled = data.complaintCategoriesEnabled
    }

    let ndChanged = false
    for (const e of NOTIFICATION_EVENT_KEYS as readonly NotificationEventKey[]) {
      if (data.notificationDefaults.events[e] !== prevSettings.notificationDefaults.events[e]) {
        changed.push({
          key: `notificationDefaults.events.${e}`,
          from: prevSettings.notificationDefaults.events[e],
          to: data.notificationDefaults.events[e],
        })
        ndChanged = true
      }
    }
    if (
      JSON.stringify(prevSettings.notificationDefaults.quietHours) !==
      JSON.stringify(data.notificationDefaults.quietHours)
    ) {
      changed.push({
        key: 'notificationDefaults.quietHours',
        from: prevSettings.notificationDefaults.quietHours,
        to: data.notificationDefaults.quietHours,
      })
      ndChanged = true
    }
    if (data.notificationDefaults.digest !== prevSettings.notificationDefaults.digest) {
      changed.push({
        key: 'notificationDefaults.digest',
        from: prevSettings.notificationDefaults.digest,
        to: data.notificationDefaults.digest,
      })
      ndChanged = true
    }
    if (ndChanged) {
      const rawNd = rawNested('notificationDefaults')
      const rawEvents = rawNd.events
      settingsUpdates.notificationDefaults = {
        ...rawNd,
        events: {
          ...(rawEvents && typeof rawEvents === 'object' && !Array.isArray(rawEvents)
            ? (rawEvents as Record<string, unknown>)
            : {}),
          ...data.notificationDefaults.events,
        },
        quietHours: data.notificationDefaults.quietHours,
        digest: data.notificationDefaults.digest,
      }
    }

    const prevBranding = prevSettings.branding
    const nextBranding = { ...prevBranding, ...brandingInput }
    if (brandingInput.emailFrom !== prevBranding.emailFrom) {
      nextBranding.emailDomainVerified = false
    }
    // Turning hide-powered-by ON needs the Pro white-label feature;
    // leaving it on after a downgrade is harmless (the footer reads
    // the plan live) and must not block unrelated saves.
    if (brandingInput.hidePoweredBy && !prevBranding.hidePoweredBy) {
      const subscription = await getSubscriptionState(collegeId).catch(() => null)
      if (!featureAllowed(subscription, 'white-label')) {
        return { ok: false, message: upgradeMessage('white-label') }
      }
    }
    let brandingChanged = false
    for (const key of [
      'productName',
      'supportEmail',
      'hidePoweredBy',
      'emailFrom',
      'emailDomainVerified',
    ] as const) {
      if (nextBranding[key] !== prevBranding[key]) {
        changed.push({
          key: `branding.${key}`,
          from: prevBranding[key],
          to: nextBranding[key],
        })
        brandingChanged = true
      }
    }
    if (brandingChanged) {
      settingsUpdates.branding = { ...rawNested('branding'), ...nextBranding }
    }

    if (changed.length === 0) return { ok: true, message: 'Nothing changed.' }

    const updateData: {
      name?: string
      attendanceThreshold?: number
      gradingScale?: string
      logoUrl?: string | null
      primaryColor?: string | null
      settings?: Prisma.InputJsonValue
    } = {}
    for (const [key, value] of Object.entries(columnUpdates)) {
      ;(updateData as Record<string, unknown>)[key] = value
    }
    if (Object.keys(settingsUpdates).length > 0) {
      const rawSettings = { ...((previous.settings as Record<string, unknown> | null) ?? {}) }
      updateData.settings = { ...rawSettings, ...settingsUpdates } as Prisma.InputJsonValue
    }
    await prisma.college.update({ where: { id: collegeId }, data: updateData })

    // The old logo is deleted only after the new one is stored, so a
    // failed save never leaves the college without a logo.
    if (previous.logoUrl && nextColumns.logoUrl !== previous.logoUrl) {
      await deleteBlobBestEffort(getFileStorage(), previous.logoUrl)
    }

    const previousValue: Record<string, AuditValue> = {}
    const newValue: Record<string, AuditValue> = {}
    for (const c of changed) {
      previousValue[c.key] = c.from
      newValue[c.key] = c.to
    }
    await bestEffort('SETTINGS_CHANGED audit', () =>
      writeAudit({
        collegeId,
        actorId: admin.user.id,
        impersonation: impersonationMarker(admin),
        action: 'SETTINGS_CHANGED',
        entityType: 'College',
        entityId: collegeId,
        previousValue,
        newValue,
      }),
    )

    revalidatePath('/admin/settings')
    return { ok: true, message: 'Settings saved.' }
  } catch (error) {
    console.error('updateCollegeSettings failed:', error)
    return { ok: false, message: 'Could not save settings — try again.' }
  }
}
