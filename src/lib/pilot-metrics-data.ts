import 'server-only'

import { prisma } from './prisma'
import { parseCollegeSettings } from './college-settings'
import {
  attendanceAdoption,
  complaintResolutionHours,
  requestsPer100Users,
  weeklyActiveStudents,
  type AdoptionResult,
} from './pilot-metrics'

// Pilot metrics data layer (Phase 6, F2). Computes the four pilot
// success metrics per college from real rows only. Definitions live
// in src/lib/pilot-metrics.ts and are shown in the UI verbatim.

export type CollegePilotMetrics = {
  collegeId: string
  collegeName: string
  isDemo: boolean
  adoption: AdoptionResult
  weeklyActive: { active: number; total: number; percent: number | null }
  complaints: { resolvedCount: number; medianHours: number | null; openCount: number }
  requests30d: number
  activeUsers: number
  requestsPer100: number | null
}

const DAY_MS = 86_400_000

export async function getCollegePilotMetrics(
  collegeId: string,
  now = new Date(),
): Promise<CollegePilotMetrics | null> {
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: { id: true, name: true, isDemo: true, settings: true },
  })
  if (!college) return null

  const from30 = new Date(now.getTime() - 30 * DAY_MS)
  const from7 = new Date(now.getTime() - 7 * DAY_MS)
  const holidays = parseCollegeSettings(college.settings).holidays.map((h) => h.date)

  const [
    slots,
    sessions,
    studentRoles,
    submissions,
    complaintsFiled,
    companion,
    notificationsRead,
    complaints,
    resolvedHistory,
    requests30d,
    activeUsers,
  ] = await Promise.all([
    prisma.timetableSlot.findMany({
      where: { collegeId },
      select: { subjectId: true, sectionId: true, dayOfWeek: true, published: true },
    }),
    prisma.attendanceSession.findMany({
      where: { collegeId, deletedAt: null, heldAt: { gte: from30, lte: now } },
      select: { subjectId: true, sectionId: true, heldAt: true },
    }),
    prisma.userRole.findMany({
      where: { collegeId, role: 'STUDENT' },
      select: { userId: true },
    }),
    prisma.submission.findMany({
      where: { collegeId, deletedAt: null, submittedAt: { gte: from7 } },
      select: { studentId: true },
    }),
    prisma.complaint.findMany({
      where: { collegeId, deletedAt: null, createdAt: { gte: from7 } },
      select: { raisedById: true },
    }),
    prisma.aiRequestLog.findMany({
      where: { collegeId, createdAt: { gte: from7 } },
      select: { userId: true },
    }),
    prisma.notification.findMany({
      where: { collegeId, readAt: { gte: from7 } },
      select: { userId: true },
    }),
    prisma.complaint.findMany({
      where: { collegeId, deletedAt: null },
      select: { id: true, createdAt: true, status: true, updatedAt: true },
    }),
    prisma.complaintHistory.findMany({
      where: { collegeId, action: 'RESOLVED' },
      orderBy: { createdAt: 'asc' },
      select: { complaintId: true, createdAt: true },
    }),
    prisma.featureRequest.count({
      where: { collegeId, createdAt: { gte: from30 } },
    }),
    prisma.user.count({ where: { collegeId, isActive: true, deletedAt: null } }),
  ])

  const resolvedAtByComplaintId: Record<string, Date> = {}
  for (const h of resolvedHistory) {
    // Ordered oldest first: first RESOLVED wins (reopens don't move
    // the first-resolution time the pilot metric promises).
    if (!resolvedAtByComplaintId[h.complaintId]) {
      resolvedAtByComplaintId[h.complaintId] = h.createdAt
    }
  }

  const resolution = complaintResolutionHours({ complaints, resolvedAtByComplaintId })

  return {
    collegeId: college.id,
    collegeName: college.name,
    isDemo: college.isDemo,
    adoption: attendanceAdoption({ slots, sessions, from: from30, to: now, holidays }),
    weeklyActive: weeklyActiveStudents({
      studentIds: studentRoles.map((r) => r.userId),
      activityUserIds: [
        submissions.map((s) => s.studentId),
        complaintsFiled.map((c) => c.raisedById),
        companion.map((a) => a.userId),
        notificationsRead.map((n) => n.userId),
      ],
    }),
    complaints: {
      ...resolution,
      openCount: complaints.filter((c) => c.status === 'OPEN' || c.status === 'IN_PROGRESS').length,
    },
    requests30d,
    activeUsers,
    requestsPer100: requestsPer100Users({ requestCount: requests30d, activeUsers }),
  }
}

export async function listPilotMetrics(): Promise<CollegePilotMetrics[]> {
  const colleges = await prisma.college.findMany({
    orderBy: { name: 'asc' },
    select: { id: true },
  })
  const out: CollegePilotMetrics[] = []
  for (const c of colleges) {
    const metrics = await getCollegePilotMetrics(c.id)
    if (metrics) out.push(metrics)
  }
  return out
}
