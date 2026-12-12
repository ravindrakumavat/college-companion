import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// Cross-tenant isolation (Phase 4, D1): seed two colleges in a
// throwaway Postgres and prove College A's contexts can never read
// College B rows through the data layer. Skips cleanly when
// TEST_DATABASE_URL is unset (docs/testing.md has the setup).
//
// DATABASE_URL is pointed at the test database BEFORE any app module
// is imported, so the shared prisma client binds to it.

const TEST_DB = process.env.TEST_DATABASE_URL
if (TEST_DB) process.env.DATABASE_URL = TEST_DB

type Ctx = import('@/lib/auth-server').AuthContext

const describeDb = TEST_DB ? describe : describe.skip

describeDb('cross-tenant isolation', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any
  let A: Awaited<ReturnType<typeof seedCollege>>
  let B: Awaited<ReturnType<typeof seedCollege>>

  async function seedCollege(tag: string) {
    const college = await prisma.college.create({
      data: { name: `College ${tag}`, slug: `test-${tag.toLowerCase()}-${Date.now()}` },
    })
    const dept = await prisma.department.create({
      data: { collegeId: college.id, name: 'Computer', code: 'COMP' },
    })
    const programme = await prisma.programme.create({
      data: { collegeId: college.id, departmentId: dept.id, name: 'BTech', code: 'BT' },
    })
    const batch = await prisma.batch.create({
      data: {
        collegeId: college.id,
        programmeId: programme.id,
        name: '2024-2028',
        startYear: 2024,
      },
    })
    const section = await prisma.section.create({
      data: { collegeId: college.id, batchId: batch.id, name: 'A' },
    })
    const term = await prisma.term.create({
      data: {
        collegeId: college.id,
        name: 'Semester 6',
        startDate: new Date('2026-01-05'),
        endDate: new Date('2026-05-15'),
        isActive: true,
      },
    })
    const subject = await prisma.subject.create({
      data: {
        collegeId: college.id,
        departmentId: dept.id,
        termId: term.id,
        code: `SUB${tag}`,
        name: `Subject ${tag}`,
        credits: 4,
      },
    })
    const mkUser = async (name: string, role: string) => {
      const user = await prisma.user.create({
        data: {
          collegeId: college.id,
          departmentId: dept.id,
          email: `${name.toLowerCase().replaceAll(' ', '.')}@${tag.toLowerCase()}.example`,
          name,
          emailVerified: true,
          twoFactorEnabled: role !== 'STUDENT',
        },
      })
      await prisma.userRole.create({ data: { collegeId: college.id, userId: user.id, role } })
      return user
    }
    const student = await mkUser(`Student ${tag}`, 'STUDENT')
    const faculty = await mkUser(`Faculty ${tag}`, 'FACULTY')
    const admin = await mkUser(`Admin ${tag}`, 'COLLEGE_ADMIN')
    await prisma.enrolment.create({
      data: {
        collegeId: college.id,
        studentId: student.id,
        subjectId: subject.id,
        sectionId: section.id,
        batchId: batch.id,
        termId: term.id,
      },
    })
    await prisma.facultyAssignment.create({
      data: {
        collegeId: college.id,
        facultyId: faculty.id,
        subjectId: subject.id,
        sectionId: section.id,
        termId: term.id,
      },
    })
    const session = await prisma.attendanceSession.create({
      data: {
        collegeId: college.id,
        subjectId: subject.id,
        sectionId: section.id,
        termId: term.id,
        markedById: faculty.id,
        heldAt: new Date('2026-02-02T09:00:00Z'),
      },
    })
    await prisma.attendanceRecord.create({
      data: {
        collegeId: college.id,
        sessionId: session.id,
        studentId: student.id,
        status: 'PRESENT',
        markedById: faculty.id,
      },
    })
    const assignment = await prisma.assignment.create({
      data: {
        collegeId: college.id,
        subjectId: subject.id,
        sectionId: section.id,
        termId: term.id,
        title: `Assignment ${tag}`,
        description: 'Test',
        dueDate: new Date('2026-03-01'),
        status: 'PUBLISHED',
        createdById: faculty.id,
      },
    })
    const submission = await prisma.submission.create({
      data: { collegeId: college.id, assignmentId: assignment.id, studentId: student.id },
    })
    await prisma.grade.create({
      data: {
        collegeId: college.id,
        submissionId: submission.id,
        marks: 90,
        totalMarks: 100,
        gradeLetter: 'A',
        released: true,
        gradedById: faculty.id,
      },
    })
    await prisma.announcement.create({
      data: {
        collegeId: college.id,
        title: `Announcement ${tag}`,
        body: 'Hello',
        category: 'ADMIN',
        postedById: admin.id,
        targetScope: 'COLLEGE',
      },
    })
    await prisma.complaint.create({
      data: {
        collegeId: college.id,
        complaintNumber: `CMP-${tag}-1`,
        raisedById: student.id,
        category: 'ACADEMIC',
        subject: `Complaint ${tag}`,
        description: 'Test complaint',
      },
    })
    const ctx = (user: { id: string; email: string; name: string }, roles: string[]): Ctx =>
      ({
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          collegeId: college.id,
          emailVerified: true,
          twoFactorEnabled: true,
          mustSetPassword: false,
        },
        collegeId: college.id,
        roles,
      }) as Ctx
    return {
      college,
      student,
      faculty,
      admin,
      studentCtx: ctx(student, ['STUDENT']),
      facultyCtx: ctx(faculty, ['FACULTY']),
      adminCtx: ctx(admin, ['COLLEGE_ADMIN']),
    }
  }

  beforeAll(async () => {
    ;({ prisma } = await import('@/lib/prisma'))
    A = await seedCollege('Alpha')
    B = await seedCollege('Beta')
  })

  afterAll(async () => {
    await prisma?.$disconnect()
  })

  it('student scope, attendance and announcements stay in-college', async () => {
    const { getStudentScope, getAttendanceData, getAnnouncementsForStudent } =
      await import('@/lib/student-data')
    const scope = await getStudentScope(A.studentCtx)
    expect(scope?.collegeId).toBe(A.college.id)
    const attendance = await getAttendanceData(A.studentCtx, scope!)
    expect(attendance.overall.total).toBe(1)
    const announcements = await getAnnouncementsForStudent(A.studentCtx, scope!)
    expect(announcements.map((a) => a.title)).toEqual(['Announcement Alpha'])
  })

  it('student complaints list contains only own-college rows', async () => {
    const { getStudentScope, getComplaintsData } = await import('@/lib/student-data')
    const scope = await getStudentScope(A.studentCtx)
    const { items } = await getComplaintsData(A.studentCtx, scope!)
    expect(items.map((i) => i.subject)).toEqual(['Complaint Alpha'])
  })

  it('admin users list never includes the other college', async () => {
    const { getAdminUsersData } = await import('@/lib/admin-data')
    const data = await getAdminUsersData(A.college.id, {})
    const emails = data.users.map((u) => u.email)
    expect(emails.length).toBeGreaterThan(0)
    expect(emails.every((e: string) => e.endsWith('@alpha.example'))).toBe(true)
  })

  it('admin complaint queue never includes the other college', async () => {
    const { getAdminComplaints } = await import('@/lib/complaints')
    const data = await getAdminComplaints(A.college.id, A.admin.id, { page: 1 })
    expect(data.items.map((i) => i.subject)).toEqual(['Complaint Alpha'])
  })

  it('a college admin cannot load another college student record', async () => {
    const { getStudentForViewer } = await import('@/lib/auth-server')
    expect(await getStudentForViewer(A.adminCtx, B.student.id)).toBeNull()
    expect(await getStudentForViewer(A.adminCtx, A.student.id)).not.toBeNull()
  })

  it('companion context contains only the asker college data', async () => {
    const { buildCompanionContext } = await import('@/lib/ai/context')
    const text = await buildCompanionContext(A.studentCtx)
    expect(text).toContain('Alpha')
    expect(text).not.toContain('Beta')
    expect(text).not.toContain(B.student.name)
  })

  it('role gates: student gets no faculty/admin scope and vice versa', async () => {
    const { getStudentScope } = await import('@/lib/student-data')
    const { getFacultyScope } = await import('@/lib/faculty-data')
    const { getAdminScope } = await import('@/lib/admin-data')
    expect(await getFacultyScope(A.studentCtx)).toBeNull()
    expect(await getAdminScope(A.studentCtx)).toBeNull()
    expect(await getStudentScope(A.facultyCtx)).toBeNull()
    expect(await getAdminScope(A.facultyCtx)).toBeNull()
  })
})
