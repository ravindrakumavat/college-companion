import 'server-only'

import { cache } from 'react'

import type { ComplaintCategory } from '@prisma/client'

import { prisma } from './prisma'
import type { AuthContext } from './auth-server'
import {
  getCollegeSettings,
  type CollegeSettings,
  type NotificationEventKey,
} from './college-settings'
import { pct, type AttendanceStatusValue } from './attendance'
import { collegeStorageUsedBytes } from './files/quota'
import { featureAllowed } from './plans'
import { getSubscriptionState } from './subscription'

// Admin settings data (Phase 2, A5). The panel at /admin/settings is
// the live configurability list: college identity/branding, academic
// policy, complaint categories + SLAs, notification defaults, and a
// link out to term structure (A1). Term dates are NOT edited here —
// they live in /admin/structure — this page only shows the active
// term and links to it.

// ---------------------------------------------------------------------------
// Labels — one spelling, shared by the form.
// ---------------------------------------------------------------------------

export const COMPLAINT_CATEGORY_OPTIONS: { value: ComplaintCategory; label: string }[] = [
  { value: 'HOSTEL', label: 'Hostel' },
  { value: 'ACADEMIC', label: 'Academic' },
  { value: 'INFRASTRUCTURE', label: 'Infrastructure' },
  { value: 'MESS', label: 'Mess' },
  { value: 'OTHER', label: 'Other' },
]

export const NOTIFICATION_EVENT_OPTIONS: {
  key: NotificationEventKey
  label: string
  description: string
}[] = [
  {
    key: 'assignmentPosted',
    label: 'Assignment posted',
    description:
      'Students are notified when a faculty member publishes an assignment or changes its due date.',
  },
  {
    key: 'gradeReleased',
    label: 'Grade released',
    description: 'Students are notified when their grades are released.',
  },
  {
    key: 'complaintUpdated',
    label: 'Complaint updated',
    description: 'Admins are notified when a complaint is filed or replied to.',
  },
  {
    key: 'announcement',
    label: 'Announcement posted',
    description:
      'Students are notified when a faculty member or HoD posts an announcement to them.',
  },
  {
    key: 'attendanceAtRisk',
    label: 'Attendance at risk',
    description:
      'No at-risk notifications are generated in Phase 2 — this switch is stored for when they arrive.',
  },
]

export type AdminSettingsData = {
  college: {
    id: string
    name: string
    slug: string
    attendanceThreshold: number
    gradingScale: string
    /** Storage pathname of the logo, or null when none is set. The
     * shell serves it through GET /api/college/logo — the raw key is
     * never rendered into the page. */
    logoUrl: string | null
    primaryColor: string | null
  }
  settings: CollegeSettings
  /** Whether this college may hide "Powered by" (Pro white-label,
   * E3; trial evaluates everything). Drives the branding switch. */
  canHidePoweredBy: boolean
  activeTerm: { id: string; name: string; startDate: string; endDate: string } | null
  /** One number per student with sessions in the active term: their
   * LOWEST subject attendance % (a student is at risk when any
   * subject pct is below the threshold — the same definition as the
   * student attendance page). The form derives the at-risk count for
   * ANY threshold from this list client-side, so the preview updates
   * as the admin types, with no extra round trip. Scoped: an admin
   * sees the whole college, an HoD only their department. */
  atRiskMinPcts: number[]
  /** Bytes of live user files (same definition as the quota check). */
  storageUsedBytes: number
  /** HoD views the panel read-only; only a college admin may save. */
  readOnly: boolean
  /** The HoD's department name, for the read-only banner and the
   * preview scope label; null for admins. */
  viewerDepartmentName: string | null
}

/**
 * Load the settings panel data. Returns null when the caller is
 * neither a college admin nor an HoD, or belongs to no college —
 * the page renders AdminOnlyNotice instead of crashing.
 */
export const getAdminSettingsData = cache(
  async (ctx: AuthContext): Promise<AdminSettingsData | null> => {
    const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
    const isHod = ctx.roles.includes('HOD')
    if ((!isAdmin && !isHod) || !ctx.collegeId) return null
    const collegeId = ctx.collegeId

    const [college, settings, term] = await Promise.all([
      prisma.college.findUnique({
        where: { id: collegeId },
        select: {
          id: true,
          name: true,
          slug: true,
          attendanceThreshold: true,
          gradingScale: true,
          logoUrl: true,
          primaryColor: true,
        },
      }),
      getCollegeSettings(collegeId),
      prisma.term.findFirst({
        where: { collegeId, isActive: true },
        select: { id: true, name: true, startDate: true, endDate: true },
      }),
    ])
    if (!college) return null

    // The HoD's department, loaded directly from the user row — no
    // term dependency, so settings still load when there is no active
    // term. It scopes the at-risk preview to their department.
    let departmentId: string | null = null
    let viewerDepartmentName: string | null = null
    if (isHod) {
      const user = await prisma.user.findUnique({
        where: { id: ctx.user.id },
        select: { departmentId: true },
      })
      departmentId = user?.departmentId ?? null
      if (departmentId) {
        const department = await prisma.department.findUnique({
          where: { id: departmentId },
          select: { name: true },
        })
        viewerDepartmentName = department?.name ?? null
      }
    }

    // An HoD with no department is a data anomaly (seed HoDs always
    // have one) — they see no preview rows, never the whole college.
    const subscription = await getSubscriptionState(collegeId).catch(() => null)
    const [atRiskMinPcts, storageUsedBytes] = await Promise.all([
      term && !(isHod && !departmentId)
        ? atRiskMinPctsFor(collegeId, term.id, departmentId)
        : Promise.resolve([]),
      collegeStorageUsedBytes(collegeId),
    ])

    return {
      college: {
        id: college.id,
        name: college.name,
        slug: college.slug,
        attendanceThreshold: college.attendanceThreshold,
        gradingScale: college.gradingScale,
        logoUrl: college.logoUrl,
        primaryColor: college.primaryColor,
      },
      settings,
      canHidePoweredBy: featureAllowed(subscription, 'white-label'),
      activeTerm: term
        ? {
            id: term.id,
            name: term.name,
            startDate: term.startDate.toISOString(),
            endDate: term.endDate.toISOString(),
          }
        : null,
      atRiskMinPcts,
      storageUsedBytes,
      readOnly: !isAdmin,
      viewerDepartmentName,
    }
  },
)

/**
 * Lowest subject attendance % per student in the active term, from
 * three bounded queries — enrolments, sessions, one groupBy — no
 * per-student round trips. Only students with
 * an ACTIVE enrolment in the term count (a student who left a subject
 * keeps historical records, but they are not "at risk" any more);
 * an HoD sees only students of their department. The pct uses the
 * shared attendance maths (PRESENT + LATE attended, EXCUSED excluded
 * from both sides, Math.round — identical to the student page), so
 * the preview can never disagree with what students see.
 */
async function atRiskMinPctsFor(
  collegeId: string,
  termId: string,
  departmentId: string | null,
): Promise<number[]> {
  const enrolments = await prisma.enrolment.findMany({
    where: {
      collegeId,
      termId,
      status: 'ACTIVE',
      ...(departmentId ? { student: { departmentId } } : {}),
    },
    select: { studentId: true },
    distinct: ['studentId'],
  })
  const studentIds = new Set(enrolments.map((e) => e.studentId))
  if (studentIds.size === 0) return []

  const sessions = await prisma.attendanceSession.findMany({
    where: { collegeId, termId, deletedAt: null },
    select: { id: true, subjectId: true },
  })
  if (sessions.length === 0) return []
  const subjectBySession = new Map(sessions.map((s) => [s.id, s.subjectId]))

  const rows = await prisma.attendanceRecord.groupBy({
    by: ['sessionId', 'studentId', 'status'],
    where: {
      sessionId: { in: sessions.map((s) => s.id) },
      studentId: { in: [...studentIds] },
      deletedAt: null,
    },
    _count: { _all: true },
  })

  const perSubject = new Map<string, { attended: number; total: number }>()
  for (const row of rows) {
    const subjectId = subjectBySession.get(row.sessionId)
    if (!subjectId) continue
    const status = row.status as AttendanceStatusValue
    if (status === 'EXCUSED') continue
    const key = `${row.studentId}:${subjectId}`
    const entry = perSubject.get(key) ?? { attended: 0, total: 0 }
    entry.total += row._count._all
    if (status === 'PRESENT' || status === 'LATE') entry.attended += row._count._all
    perSubject.set(key, entry)
  }

  const minByStudent = new Map<string, number>()
  for (const [key, counts] of perSubject) {
    if (counts.total <= 0) continue
    const studentId = key.split(':')[0] as string
    const p = pct(counts.attended, counts.total)
    const prev = minByStudent.get(studentId)
    if (prev === undefined || p < prev) minByStudent.set(studentId, p)
  }
  return [...minByStudent.values()]
}
