import type { PrismaClient, Role } from '@prisma/client'

// Demo college (Phase 5, E2). One seeded tenant with clearly fake
// data for sales demos — never demo on a real college's data, and
// never put real student data here. Every name is labelled Demo,
// every email is @demo.example, roll numbers are DEMO###.
//
// This module is shared by prisma/seed.ts (creates/refreshes the
// demo tenant with the seed password) and the platform reset action
// (wipes + reseeds). It takes the Prisma client as a parameter and
// imports no app singletons, so the seed script can use it with its
// own client. Callers own authorisation: the reset action requires
// a super-admin and re-checks isDemo server-side; wipeDemoCollege
// also refuses a non-demo tenant itself, defence in depth.
//
// Reset safety: every delete is scoped by collegeId of the demo
// tenant. Demo login accounts (@demo.example users, their roles and
// credential accounts) are preserved so the demo password keeps
// working after a reset; any other user who somehow landed in the
// demo tenant is deleted. Audit logs are kept (append-only rule) —
// the reset itself is audited by the caller.

export const DEMO_COLLEGE_SLUG = 'demo-college'
export const DEMO_EMAIL_DOMAIN = 'demo.example'

const DEMO_USERS: { name: string; email: string; role: Role; rollNumber?: string }[] = [
  { name: 'Demo Admin', email: `admin@${DEMO_EMAIL_DOMAIN}`, role: 'COLLEGE_ADMIN' },
  { name: 'Demo Faculty One', email: `faculty.one@${DEMO_EMAIL_DOMAIN}`, role: 'FACULTY' },
  { name: 'Demo Faculty Two', email: `faculty.two@${DEMO_EMAIL_DOMAIN}`, role: 'FACULTY' },
  {
    name: 'Demo Student One',
    email: `student.one@${DEMO_EMAIL_DOMAIN}`,
    role: 'STUDENT',
    rollNumber: 'DEMO001',
  },
  {
    name: 'Demo Student Two',
    email: `student.two@${DEMO_EMAIL_DOMAIN}`,
    role: 'STUDENT',
    rollNumber: 'DEMO002',
  },
  {
    name: 'Demo Student Three',
    email: `student.three@${DEMO_EMAIL_DOMAIN}`,
    role: 'STUDENT',
    rollNumber: 'DEMO003',
  },
  {
    name: 'Demo Student Four',
    email: `student.four@${DEMO_EMAIL_DOMAIN}`,
    role: 'STUDENT',
    rollNumber: 'DEMO004',
  },
  {
    name: 'Demo Student Five',
    email: `student.five@${DEMO_EMAIL_DOMAIN}`,
    role: 'STUDENT',
    rollNumber: 'DEMO005',
  },
  {
    name: 'Demo Student Six',
    email: `student.six@${DEMO_EMAIL_DOMAIN}`,
    role: 'STUDENT',
    rollNumber: 'DEMO006',
  },
]

const DEMO_SUBJECTS = [
  {
    code: 'DEMO101',
    name: 'Demo Subject: Programming Basics',
    faculty: `faculty.one@${DEMO_EMAIL_DOMAIN}`,
  },
  { code: 'DEMO102', name: 'Demo Subject: Databases', faculty: `faculty.two@${DEMO_EMAIL_DOMAIN}` },
  {
    code: 'DEMO103',
    name: 'Demo Subject: Web Development',
    faculty: `faculty.one@${DEMO_EMAIL_DOMAIN}`,
  },
]

/** Delete every tenant-scoped row of the demo college except the
 * preserved demo login accounts and the audit log. Refuses when the
 * college is not flagged isDemo. */
export async function wipeDemoCollegeData(prisma: PrismaClient, collegeId: string): Promise<void> {
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: { isDemo: true },
  })
  if (!college?.isDemo) {
    throw new Error('Refusing to wipe a college that is not the demo tenant.')
  }
  const where = { collegeId }
  // Transactional + structure, FK-safe order. All scoped to the demo
  // tenant — there is no unscoped delete in this function.
  await prisma.notificationDelivery.deleteMany({ where })
  await prisma.pushSubscription.deleteMany({ where })
  await prisma.aiRequestLog.deleteMany({ where })
  await prisma.dataRequest.deleteMany({ where })
  await prisma.notification.deleteMany({ where })
  await prisma.complaintHistory.deleteMany({ where })
  await prisma.complaintReply.deleteMany({ where })
  await prisma.complaint.deleteMany({ where })
  await prisma.grade.deleteMany({ where })
  await prisma.submission.deleteMany({ where })
  await prisma.attendanceRecord.deleteMany({ where })
  await prisma.attendanceSession.deleteMany({ where })
  await prisma.note.deleteMany({ where })
  await prisma.file.deleteMany({ where })
  await prisma.timetableSlot.deleteMany({ where })
  await prisma.assignment.deleteMany({ where })
  await prisma.announcement.deleteMany({ where })
  await prisma.invoice.deleteMany({ where })
  await prisma.importJob.deleteMany({ where })
  await prisma.enrolment.deleteMany({ where })
  await prisma.facultyAssignment.deleteMany({ where })
  await prisma.impersonationSession.deleteMany({ where })
  await prisma.session.deleteMany({ where })
  // Users: preserve the demo login accounts; remove anyone else who
  // landed in the demo tenant (roles/accounts cascade with the user).
  const preserved = DEMO_USERS.map((u) => u.email)
  await prisma.user.updateMany({
    where: { collegeId, email: { in: preserved } },
    data: { departmentId: null },
  })
  await prisma.user.deleteMany({ where: { collegeId, email: { notIn: preserved } } })
  await prisma.subject.deleteMany({ where })
  await prisma.section.deleteMany({ where })
  await prisma.batch.deleteMany({ where })
  await prisma.programme.deleteMany({ where })
  await prisma.term.deleteMany({ where })
  await prisma.department.deleteMany({ where })
  await prisma.subscription.deleteMany({ where })
}

/** Create/refresh the demo tenant and its fake data. Idempotent:
 * wipes first (preserving demo logins), then reseeds, so the seed
 * script and the platform reset produce the same known state.
 * `passwordHash` is applied to demo accounts that do not have one
 * yet (seed passes the SEED_DEMO_PASSWORD hash; the reset action
 * passes a random placeholder hash so preserved logins keep their
 * existing password). */
export async function ensureDemoCollege(
  prisma: PrismaClient,
  passwordHash: string,
): Promise<{ collegeId: string }> {
  const college = await prisma.college.upsert({
    where: { slug: DEMO_COLLEGE_SLUG },
    update: { name: 'Demo Institute of Technology (Example)', isDemo: true, status: 'ACTIVE' },
    create: {
      slug: DEMO_COLLEGE_SLUG,
      name: 'Demo Institute of Technology (Example)',
      isDemo: true,
      status: 'ACTIVE',
      state: 'Maharashtra',
      attendanceThreshold: 75,
      gradingScale: 'CGPA_10',
    },
  })
  await wipeDemoCollegeData(prisma, college.id)
  const collegeId = college.id

  await prisma.subscription.create({
    data: {
      collegeId,
      plan: 'PRO',
      status: 'ACTIVE',
      studentLimit: 500,
      storageLimitMb: 1024,
      aiEnabled: true,
      aiDailyCap: 100,
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    },
  })

  const department = await prisma.department.create({
    data: { collegeId, name: 'Demo Computer Engineering', code: 'DEMO-CE' },
  })
  const programme = await prisma.programme.create({
    data: {
      collegeId,
      departmentId: department.id,
      name: 'Demo B.E. Computer Engineering',
      code: 'DEMO-BE-CE',
      durationYears: 4,
    },
  })
  const batch = await prisma.batch.create({
    data: {
      collegeId,
      programmeId: programme.id,
      name: 'Demo 2023-2027',
      startYear: 2023,
      endYear: 2027,
    },
  })
  const section = await prisma.section.create({
    data: { collegeId, batchId: batch.id, name: 'A' },
  })
  const now = new Date()
  const term = await prisma.term.create({
    data: {
      collegeId,
      name: 'Demo Semester 6',
      startDate: new Date(now.getFullYear(), 0, 5),
      endDate: new Date(now.getFullYear(), 4, 30),
      isActive: true,
    },
  })

  const userByEmail = new Map<string, string>()
  for (const demoUser of DEMO_USERS) {
    const user = await prisma.user.upsert({
      where: { collegeId_email: { collegeId, email: demoUser.email } },
      update: {
        name: demoUser.name,
        rollNumber: demoUser.rollNumber ?? null,
        departmentId: department.id,
        isActive: true,
        deletedAt: null,
      },
      create: {
        collegeId,
        email: demoUser.email,
        name: demoUser.name,
        rollNumber: demoUser.rollNumber ?? null,
        departmentId: department.id,
        passwordHash,
        emailVerified: true,
        mustSetPassword: false,
        isActive: true,
      },
    })
    userByEmail.set(demoUser.email, user.id)
    await prisma.userRole.upsert({
      where: {
        userId_role_collegeId: { userId: user.id, role: demoUser.role, collegeId },
      },
      update: {},
      create: { collegeId, userId: user.id, role: demoUser.role },
    })
    const account = await prisma.account.findFirst({
      where: { userId: user.id, providerId: 'credential' },
      select: { id: true },
    })
    if (!account) {
      await prisma.account.create({
        data: {
          accountId: user.id,
          providerId: 'credential',
          userId: user.id,
          password: passwordHash,
        },
      })
    }
  }

  const studentIds = DEMO_USERS.filter((u) => u.role === 'STUDENT').map(
    (u) => userByEmail.get(u.email) as string,
  )
  const adminId = userByEmail.get(`admin@${DEMO_EMAIL_DOMAIN}`) as string

  for (const [index, demoSubject] of DEMO_SUBJECTS.entries()) {
    const subject = await prisma.subject.create({
      data: {
        collegeId,
        departmentId: department.id,
        termId: term.id,
        code: demoSubject.code,
        name: demoSubject.name,
        credits: 4,
      },
    })
    const facultyId = userByEmail.get(demoSubject.faculty) as string
    await prisma.facultyAssignment.create({
      data: { collegeId, facultyId, subjectId: subject.id, sectionId: section.id, termId: term.id },
    })
    for (const studentId of studentIds) {
      await prisma.enrolment.create({
        data: {
          collegeId,
          studentId,
          subjectId: subject.id,
          sectionId: section.id,
          batchId: batch.id,
          termId: term.id,
        },
      })
    }
    await prisma.timetableSlot.create({
      data: {
        collegeId,
        termId: term.id,
        sectionId: section.id,
        subjectId: subject.id,
        facultyId,
        dayOfWeek: index,
        startTime: '09:00',
        endTime: '10:00',
        room: 'Demo Room 101',
        published: true,
      },
    })
    // Five marked sessions per subject; the last student is below
    // the 75% threshold so at-risk views have something to show.
    for (let sessionIndex = 0; sessionIndex < 5; sessionIndex++) {
      const heldAt = new Date(now.getTime() - (sessionIndex + 1) * 24 * 60 * 60 * 1000)
      const session = await prisma.attendanceSession.create({
        data: {
          collegeId,
          subjectId: subject.id,
          sectionId: section.id,
          termId: term.id,
          markedById: facultyId,
          heldAt,
          topic: `Demo lecture ${sessionIndex + 1}`,
        },
      })
      for (const [studentIndex, studentId] of studentIds.entries()) {
        const absent = studentIndex === studentIds.length - 1 && sessionIndex < 3
        await prisma.attendanceRecord.create({
          data: {
            collegeId,
            sessionId: session.id,
            studentId,
            status: absent ? 'ABSENT' : 'PRESENT',
            markedById: facultyId,
          },
        })
      }
    }
    await prisma.assignment.create({
      data: {
        collegeId,
        subjectId: subject.id,
        sectionId: section.id,
        termId: term.id,
        title: `Demo assignment: ${demoSubject.name}`,
        description: 'Example assignment for the demo college. Nothing here is real coursework.',
        dueDate: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        totalMarks: 20,
        status: 'PUBLISHED',
        createdById: facultyId,
      },
    })
  }

  await prisma.announcement.create({
    data: {
      collegeId,
      postedById: adminId,
      title: 'Welcome to the demo college',
      body: 'This is example data for trying College Companion. Names, students and records here are fake.',
      category: 'ADMIN',
      targetScope: 'COLLEGE',
      pinned: true,
    },
  })
  await prisma.complaint.create({
    data: {
      collegeId,
      complaintNumber: 'DEMO-CMP-0001',
      raisedById: studentIds[0],
      assignedToId: adminId,
      category: 'OTHER',
      subject: 'Demo complaint: example ticket',
      description: 'Example complaint so the queue is not empty during a demo.',
      status: 'OPEN',
      priority: 'MEDIUM',
    },
  })

  return { collegeId }
}
