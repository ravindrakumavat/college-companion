import 'server-only'

import type { AuthContext } from '@/lib/auth-server'
import { prisma } from '@/lib/prisma'
import {
  getAssignmentsData,
  getAttendanceData,
  getComplaintsData,
  getNotesData,
  getStudentScope,
  getTimetableData,
} from '@/lib/student-data'
import { getFacultyDashboardData, getFacultyScope } from '@/lib/faculty-data'
import { computeGpa } from '@/lib/grading'

// Retrieval context for the AI companion (Phase 3, C1).
//
// HARD PERMISSION BOUNDARY: this function takes ONLY the signed-in
// user's AuthContext. There is no parameter by which another user's
// data could be requested — every loader below is the same own-data
// loader the corresponding page uses, scoped by ctx.user.id and
// ctx.collegeId. Class rank is deliberately excluded (it is derived
// from other students' grades). Notes contribute metadata only
// (titles/subjects), never file contents.

const MAX_CONTEXT_CHARS = 6000
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Today in Asia/Kolkata: dayOfWeek with Monday = 0 (the timetable
 * convention) plus a human date label. */
function todayInKolkata(): { dayOfWeek: number; label: string } {
  const now = new Date()
  const weekday = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(now)
  const index = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(weekday)
  const label = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(now)
  return { dayOfWeek: index === -1 ? 0 : index, label }
}

function wallClockDate(iso: string): string {
  return iso.slice(0, 10)
}

async function studentContext(ctx: AuthContext): Promise<string | null> {
  const scope = await getStudentScope(ctx)
  if (!scope) return null

  const [attendance, pending, overdue, timetable, complaints, notes, grades] = await Promise.all([
    getAttendanceData(ctx, scope),
    getAssignmentsData(ctx, scope, { status: 'pending', page: 1 }),
    getAssignmentsData(ctx, scope, { status: 'overdue', page: 1 }),
    getTimetableData(ctx, scope),
    getComplaintsData(ctx, scope),
    getNotesData(ctx, scope, { page: 1 }),
    // Released grades only — unreleased grades are invisible to the
    // student everywhere else, so they are invisible here too.
    prisma.grade.findMany({
      where: {
        collegeId: scope.collegeId,
        released: true,
        deletedAt: null,
        submission: { studentId: ctx.user.id, deletedAt: null },
      },
      select: {
        gradeLetter: true,
        marks: true,
        totalMarks: true,
        submission: {
          select: {
            assignment: {
              select: {
                title: true,
                subject: { select: { code: true, name: true, credits: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
  ])

  const { dayOfWeek, label } = todayInKolkata()
  const lines: string[] = []
  lines.push(
    `Student: ${ctx.user.name}. College: ${scope.collegeName}. Department: ${scope.department.name}. Section ${scope.section.name}, batch ${scope.batch.name}. Term: ${scope.term.name}. Today: ${label}.`,
  )

  lines.push(
    `Attendance overall: ${attendance.overall.pct}% (${attendance.overall.attended} of ${attendance.overall.total} lectures). College threshold: ${attendance.threshold}%. Subjects below threshold: ${attendance.atRiskCount}.`,
  )
  for (const s of attendance.subjects) {
    lines.push(
      `- ${s.code} ${s.name}: ${s.pct}% (${s.attended}/${s.total})${s.total > 0 && s.pct < attendance.threshold ? ' — BELOW THRESHOLD' : ''}`,
    )
  }
  if (attendance.lecturesToRecover > 0) {
    lines.push(
      `Lectures to attend consecutively to recover the worst subject to threshold: ${attendance.lecturesToRecover}.`,
    )
  }

  const upcoming = [...overdue.items, ...pending.items]
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))
    .slice(0, 10)
  lines.push(`Pending assignments: ${pending.total}. Overdue assignments: ${overdue.total}.`)
  for (const a of upcoming) {
    lines.push(
      `- "${a.title}" (${a.subject}) due ${wallClockDate(a.dueDate)} — ${a.status}${a.totalMarks ? `, ${a.totalMarks} marks` : ''}`,
    )
  }

  const todays = timetable.slots.filter((s) => s.dayOfWeek === dayOfWeek)
  lines.push(
    todays.length > 0
      ? `Today's timetable (${DAY_NAMES[dayOfWeek]}): ${todays
          .map(
            (s) =>
              `${s.startTime}–${s.endTime} ${s.subject ?? s.title ?? s.type}${s.room ? ` in ${s.room}` : ''}${s.isExam ? ' (exam)' : ''}`,
          )
          .join('; ')}.`
      : `No lectures on today's timetable (${DAY_NAMES[dayOfWeek]}).`,
  )
  if (timetable.exams.length > 0) {
    lines.push(
      `Exam slots: ${timetable.exams
        .map(
          (s) =>
            `${DAY_NAMES[s.dayOfWeek]} ${s.startTime} ${s.subject ?? s.title ?? 'Exam'}${s.room ? ` in ${s.room}` : ''}`,
        )
        .join('; ')}.`,
    )
  }
  const futureHolidays = timetable.holidays.filter(
    (h) => h.date >= new Date().toISOString().slice(0, 10),
  )
  if (futureHolidays.length > 0) {
    lines.push(
      `Upcoming holidays: ${futureHolidays
        .slice(0, 5)
        .map((h) => `${h.name} on ${h.date}`)
        .join('; ')}.`,
    )
  }

  const gpa = computeGpa(
    grades.map((g) => ({
      gradeLetter: g.gradeLetter,
      marks: g.marks === null ? null : Number(g.marks),
      totalMarks: g.totalMarks === null ? null : Number(g.totalMarks),
      credits: g.submission.assignment.subject.credits,
    })),
  )
  lines.push(
    gpa === null
      ? 'No released grades yet, so no GPA.'
      : `GPA from released grades: ${gpa.toFixed(2)} (10-point scale).`,
  )
  for (const g of grades.slice(0, 10)) {
    const a = g.submission.assignment
    const marks =
      g.marks !== null && g.totalMarks !== null ? `${Number(g.marks)}/${Number(g.totalMarks)}` : ''
    lines.push(
      `- Released grade: ${a.subject.code} "${a.title}" ${[marks, g.gradeLetter ?? ''].filter(Boolean).join(', ')}`,
    )
  }

  const open = complaints.items.filter((c) => c.status === 'OPEN' || c.status === 'IN_PROGRESS')
  lines.push(`Open complaints raised by the student: ${open.length}.`)
  for (const c of open.slice(0, 5)) {
    lines.push(`- ${c.number} "${c.subject}" (${c.category}) — ${c.status.toLowerCase()}`)
  }

  if (notes.items.length > 0) {
    lines.push(
      `Notes available to the student (titles only): ${notes.items
        .slice(0, 10)
        .map((n) => `"${n.title}" (${n.subject})`)
        .join('; ')}.`,
    )
  }

  return lines.join('\n')
}

async function staffContext(ctx: AuthContext): Promise<string | null> {
  const scope = await getFacultyScope(ctx)
  const college = ctx.collegeId
    ? await prisma.college.findUnique({
        where: { id: ctx.collegeId },
        select: { name: true },
      })
    : null
  const roles = ctx.roles.join(', ')
  const lines: string[] = [
    `Staff member: ${ctx.user.name}. Roles: ${roles}. College: ${college?.name ?? 'unknown'}. Today: ${todayInKolkata().label}.`,
  ]

  if (scope) {
    const dashboard = await getFacultyDashboardData(ctx, scope)
    lines.push(
      `Term: ${scope.term.name}.${scope.department ? ` Department: ${scope.department.name}.` : ''} Classes: ${dashboard.classCount}. Students across classes: ${dashboard.studentCount}. Submissions awaiting grading: ${dashboard.pendingGrading}. Students below attendance threshold in their classes: ${dashboard.atRiskCount}.`,
    )
    const ownClasses = scope.assignments.filter((a) =>
      scope.ownKeys.includes(`${a.subjectId}:${a.sectionId}`),
    )
    if (ownClasses.length > 0) {
      lines.push(
        `Own classes: ${ownClasses
          .map((a) => `${a.subjectCode} ${a.subjectName} section ${a.sectionName}`)
          .join('; ')}.`,
      )
    }
    if (dashboard.today.length > 0) {
      lines.push(
        `Today's lectures: ${dashboard.today
          .map(
            (l) =>
              `${l.startTime}–${l.endTime} ${l.subjectCode} section ${l.sectionName} (${l.state})`,
          )
          .join('; ')}.`,
      )
    } else {
      lines.push('No lectures scheduled for them today.')
    }
  }

  if (ctx.collegeId) {
    const assigned = await prisma.complaint.findMany({
      where: {
        collegeId: ctx.collegeId,
        assignedToId: ctx.user.id,
        deletedAt: null,
        status: { in: ['OPEN', 'IN_PROGRESS'] },
      },
      select: { complaintNumber: true, subject: true, category: true, status: true },
      orderBy: { createdAt: 'asc' },
      take: 10,
    })
    lines.push(`Open complaints assigned to them: ${assigned.length}.`)
    for (const c of assigned) {
      lines.push(
        `- ${c.complaintNumber} "${c.subject}" (${c.category}) — ${c.status.toLowerCase()}`,
      )
    }
  }

  return lines.join('\n')
}

/** Build the retrieval context for the signed-in user. Students get
 * their academic record; staff get their teaching summary. Returns
 * null when the user has no college context to answer from (e.g. a
 * student with no active enrolment). */
export async function buildCompanionContext(ctx: AuthContext): Promise<string | null> {
  const text = ctx.roles.includes('STUDENT')
    ? ((await studentContext(ctx)) ?? (await staffContext(ctx)))
    : await staffContext(ctx)
  if (!text) return null
  return text.length > MAX_CONTEXT_CHARS ? text.slice(0, MAX_CONTEXT_CHARS) : text
}
