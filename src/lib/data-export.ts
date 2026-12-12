import 'server-only'

import { prisma } from './prisma'
import { buildExportDocument } from './privacy'
import type { AuthContext } from './auth-server'

// Self-serve data export (Phase 4, D3). Own-data only by
// construction: every query filters on the signed-in user's id AND
// college (college-less super-admin exports just their profile).
// Released grades only — unreleased grades are invisible to
// students everywhere else, and the export is not a side door.
// Complaint replies exclude internal staff notes for the same
// reason. File contents are not bundled; metadata only.

export async function buildOwnDataExport(ctx: AuthContext) {
  const userId = ctx.user.id
  const collegeId = ctx.collegeId

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      rollNumber: true,
      address: true,
      emailVerified: true,
      twoFactorEnabled: true,
      notificationPrefs: true,
      createdAt: true,
      college: { select: { name: true, slug: true } },
      department: { select: { name: true } },
    },
  })

  const scoped = collegeId ? { collegeId } : { collegeId: '__none__' }

  const [enrolments, attendance, submissions, complaints, dataRequests] = await Promise.all([
    prisma.enrolment.findMany({
      where: { studentId: userId, ...scoped },
      orderBy: { createdAt: 'asc' },
      select: {
        status: true,
        subject: { select: { code: true, name: true, credits: true } },
        section: { select: { name: true } },
        term: { select: { name: true } },
      },
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId: userId, deletedAt: null, ...scoped },
      orderBy: { session: { heldAt: 'asc' } },
      select: {
        status: true,
        session: {
          select: {
            heldAt: true,
            topic: true,
            subject: { select: { code: true, name: true } },
          },
        },
      },
    }),
    prisma.submission.findMany({
      where: { studentId: userId, deletedAt: null, ...scoped },
      orderBy: { submittedAt: 'asc' },
      select: {
        submittedAt: true,
        isLate: true,
        note: true,
        assignment: {
          select: {
            title: true,
            dueDate: true,
            totalMarks: true,
            subject: { select: { code: true, name: true } },
          },
        },
        file: { select: { fileName: true, mimeType: true, sizeBytes: true } },
        grade: {
          select: {
            marks: true,
            totalMarks: true,
            gradeLetter: true,
            feedback: true,
            released: true,
          },
        },
      },
    }),
    prisma.complaint.findMany({
      where: { raisedById: userId, deletedAt: null, ...scoped },
      orderBy: { createdAt: 'asc' },
      select: {
        complaintNumber: true,
        category: true,
        status: true,
        priority: true,
        subject: true,
        description: true,
        createdAt: true,
        updatedAt: true,
        replies: {
          where: { isInternal: false, deletedAt: null },
          orderBy: { createdAt: 'asc' },
          select: { body: true, createdAt: true },
        },
      },
    }),
    prisma.dataRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: {
        type: true,
        status: true,
        reason: true,
        decisionReason: true,
        createdAt: true,
        decidedAt: true,
      },
    }),
  ])

  const grades = submissions
    .filter((s) => s.grade?.released)
    .map((s) => ({
      assignment: s.assignment.title,
      subject: s.assignment.subject,
      marks: s.grade?.marks?.toString() ?? null,
      totalMarks: s.grade?.totalMarks?.toString() ?? null,
      gradeLetter: s.grade?.gradeLetter ?? null,
      feedback: s.grade?.feedback ?? null,
    }))

  return buildExportDocument({
    exportedAt: new Date(),
    profile: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      rollNumber: user.rollNumber,
      address: user.address,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      college: user.college,
      department: user.department?.name ?? null,
      accountCreatedAt: user.createdAt.toISOString(),
    },
    roles: ctx.roles,
    enrolments,
    attendance: attendance.map((a) => ({
      status: a.status,
      heldAt: a.session.heldAt.toISOString(),
      topic: a.session.topic,
      subject: a.session.subject,
    })),
    grades,
    submissions: submissions.map((s) => ({
      assignment: s.assignment.title,
      subject: s.assignment.subject,
      dueDate: s.assignment.dueDate.toISOString(),
      submittedAt: s.submittedAt.toISOString(),
      isLate: s.isLate,
      note: s.note,
      file: s.file,
    })),
    complaints,
    notificationPrefs: user.notificationPrefs,
    dataRequests,
  })
}
