import 'server-only'

import { prisma } from './prisma'
import { parseCollegeSettings } from './college-settings'
import { deriveSetupChecklist, type SetupStep } from './onboarding'

// Onboarding reads (Phase 5, E2). Checklist facts come from live
// counts in the admin's own college; signup requests are platform
// data (super-admin pages only).

export async function getSetupChecklist(collegeId: string): Promise<SetupStep[]> {
  const [college, departments, faculty, students, publishedSlots, attendanceSessions] =
    await Promise.all([
      prisma.college.findUnique({
        where: { id: collegeId },
        select: { logoUrl: true, primaryColor: true, settings: true },
      }),
      prisma.department.count({ where: { collegeId } }),
      prisma.userRole.count({ where: { collegeId, role: { in: ['FACULTY', 'HOD'] } } }),
      prisma.userRole.count({ where: { collegeId, role: 'STUDENT' } }),
      prisma.timetableSlot.count({ where: { collegeId, published: true } }),
      prisma.attendanceSession.count({ where: { collegeId, deletedAt: null } }),
    ])
  const settings = parseCollegeSettings(college?.settings)
  return deriveSetupChecklist({
    brandingDone: Boolean(college?.logoUrl || college?.primaryColor),
    termsAccepted: Boolean(settings.termsAcceptedAt),
    departmentCount: departments,
    facultyCount: faculty,
    studentCount: students,
    publishedSlotCount: publishedSlots,
    attendanceSessionCount: attendanceSessions,
  })
}

export type SignupRequestItem = {
  id: string
  collegeName: string
  city: string
  state: string
  contactName: string
  contactEmail: string
  contactPhone: string | null
  approxStudents: number | null
  message: string | null
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  decisionReason: string | null
  decidedAt: string | null
  collegeId: string | null
  createdAt: string
}

export async function listSignupRequests(): Promise<SignupRequestItem[]> {
  const rows = await prisma.collegeSignupRequest.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 100,
  })
  // PENDING first regardless of enum ordering.
  const rank = { PENDING: 0, APPROVED: 1, REJECTED: 2 } as const
  return rows
    .sort(
      (a, b) => rank[a.status] - rank[b.status] || b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .map((r) => ({
      id: r.id,
      collegeName: r.collegeName,
      city: r.city,
      state: r.state,
      contactName: r.contactName,
      contactEmail: r.contactEmail,
      contactPhone: r.contactPhone,
      approxStudents: r.approxStudents,
      message: r.message,
      status: r.status,
      decisionReason: r.decisionReason,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      collegeId: r.collegeId,
      createdAt: r.createdAt.toISOString(),
    }))
}

export async function pendingSignupRequestCount(): Promise<number> {
  return prisma.collegeSignupRequest.count({ where: { status: 'PENDING' } })
}
