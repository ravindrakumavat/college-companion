// College Companion — demo seed (Phase 0).
//
// Seeds ONE demo college (VESIT) mirroring src/lib/mock-data.ts: one demo
// student (Aarav Mehta), 6 subjects, assignments, timetable, notes,
// complaints and notifications. Demo data ONLY — never seed real data.
//
// Idempotency: structural rows (college, departments, users, subjects,
// enrolments, faculty assignments) are upserted; transactional rows
// (attendance, submissions, grades, notes, files, complaints, announcements,
// notifications, billing) are deleted for the demo college first, then
// re-created, so re-running the seed resets the demo college to a known state.
//
// Demo passwords: every seeded user gets the password from the
// SEED_DEMO_PASSWORD environment variable (bcrypt). There is no password
// in this file — set SEED_DEMO_PASSWORD in .env.local (see .env.example)
// and rotate it before any staging run. Phase 1 replaces seed logins
// with real auth.
//
// Safety guard: the seed refuses to run against a non-local database host
// unless SEED_ALLOW_REMOTE=true is set explicitly. Local development uses
// localhost, so the guard never triggers there.

import {
  AnnouncementCategory,
  ComplaintCategory,
  ComplaintHistoryAction,
  ComplaintPriority,
  ComplaintStatus,
  NoteType,
  NotificationType,
  PrismaClient,
  Role,
  SlotType,
} from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import bcrypt from 'bcryptjs'

import { ensureDemoCollege } from '../src/lib/demo-college'

// Prisma 7: the client needs a driver adapter. DATABASE_URL is required at
// runtime (migrate deploy / seed connect to it); validate / generate /
// migrate diff only need it set to any placeholder value.
const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error('DATABASE_URL is not set — copy .env.example to .env.local and fill it in.')
}

const seedPassword = process.env.SEED_DEMO_PASSWORD
if (!seedPassword) {
  throw new Error(
    'SEED_DEMO_PASSWORD is not set — copy .env.example to .env.local and set it to a throwaway demo password.',
  )
}
// Narrowed to string here — the throw above guarantees it is set. main()
// runs in a different scope, so keep the narrowed value in its own const.
const demoPassword: string = seedPassword

// Refuse to seed anything that does not look like a local database, unless
// the operator explicitly opts in. This is what stops a careless
// `npm run db:seed` from wiping a staging or production database.
const dbHost = new URL(connectionString).hostname
const isLocalHost = dbHost === 'localhost' || dbHost === '127.0.0.1' || dbHost === '::1'
if (!isLocalHost && process.env.SEED_ALLOW_REMOTE !== 'true') {
  throw new Error(
    `Refusing to seed non-local database host "${dbHost}" — set SEED_ALLOW_REMOTE=true to override.`,
  )
}

const adapter = new PrismaPg({ connectionString })
const prisma = new PrismaClient({ adapter })

// ---------------------------------------------------------------------------
// Demo data (mirrors src/lib/mock-data.ts)
// ---------------------------------------------------------------------------

const FACULTY = [
  { name: 'Dr. Anjali Rao', email: 'anjali.rao@vesit.edu.in' },
  { name: 'Prof. Vikram Joshi', email: 'vikram.joshi@vesit.edu.in' },
  { name: 'Dr. Neha Sharma', email: 'neha.sharma@vesit.edu.in' },
  { name: 'Prof. Rahul Iyer', email: 'rahul.iyer@vesit.edu.in' },
  { name: 'Dr. Sara Khan', email: 'sara.khan@vesit.edu.in' },
] as const

const STUDENTS = [
  {
    name: 'Aarav Mehta',
    email: 'aarav.mehta@vesit.edu.in',
    rollNumber: 'CS21B074',
    phone: '+91 98765 43210',
    address: 'Hostel Block C, Room 412, VESIT, Chembur, Mumbai',
  },
  { name: 'Riya Kapoor', email: 'riya.kapoor@vesit.edu.in', rollNumber: 'CS21B075' },
  { name: 'Karan Shah', email: 'karan.shah@vesit.edu.in', rollNumber: 'CS21B076' },
  { name: 'Sahil Joshi', email: 'sahil.joshi@vesit.edu.in', rollNumber: 'CS21B077' },
] as const

const SUBJECTS = [
  {
    code: 'CSC601',
    name: 'System Programming',
    faculty: 'Dr. Anjali Rao',
    color: 'sky',
    credits: 4,
    attended: 38,
    total: 42,
  },
  {
    code: 'CSC602',
    name: 'Cryptography & Security',
    faculty: 'Prof. Vikram Joshi',
    color: 'violet',
    credits: 4,
    attended: 30,
    total: 40,
  },
  {
    code: 'CSC603',
    name: 'Mobile Computing',
    faculty: 'Dr. Neha Sharma',
    color: 'emerald',
    credits: 4,
    attended: 26,
    total: 38,
  },
  {
    code: 'CSC604',
    name: 'AI & Soft Computing',
    faculty: 'Prof. Rahul Iyer',
    color: 'amber',
    credits: 4,
    attended: 35,
    total: 39,
  },
  {
    code: 'CSDLO601',
    name: 'Cloud Computing',
    faculty: 'Dr. Sara Khan',
    color: 'rose',
    credits: 4,
    attended: 20,
    total: 36,
  },
  {
    code: 'CSL601',
    name: 'System Programming Lab',
    // NOTE: the old mock data spells this 'Prof. Anjali Rao', but the seeded
    // faculty user is 'Dr. Anjali Rao' (same person, teaches CSC601) — the
    // seed must use the FACULTY name or the lookup below returns undefined.
    faculty: 'Dr. Anjali Rao',
    color: 'cyan',
    credits: 2,
    attended: 14,
    total: 14,
  },
] as const

const ASSIGNMENTS = [
  {
    id: 'a1',
    title: 'Lex & Yacc parser implementation',
    subject: 'System Programming',
    dueDate: '2026-05-19T23:59:00',
    description:
      'Build a calculator using lex and yacc with floating point and parenthesis support.',
    allowLate: false,
    resubmissionAllowed: false,
  },
  {
    id: 'a2',
    title: 'AES-128 encryption demo',
    subject: 'Cryptography & Security',
    dueDate: '2026-05-22T23:59:00',
    description: 'Implement AES-128 in Python and provide a 1-page report on key expansion.',
    allowLate: false,
    resubmissionAllowed: false,
  },
  {
    id: 'a3',
    title: 'Android sensor app prototype',
    subject: 'Mobile Computing',
    dueDate: '2026-05-25T23:59:00',
    description: 'Build a prototype Android app that visualises accelerometer data in real-time.',
    allowLate: false,
    resubmissionAllowed: false,
  },
  {
    id: 'a4',
    title: 'Genetic algorithm for TSP',
    subject: 'AI & Soft Computing',
    dueDate: '2026-05-12T23:59:00',
    description: '20-city travelling salesman solved with a genetic algorithm.',
    // Submitted by Aarav in the seed with no released grade — the demo's
    // resubmission path (T2) is only exercisable because this is true.
    // Late is allowed too: under the server's deadline rule a
    // resubmission after the due date is a late submission, so without
    // this the seeded resubmit case would be offered by nothing and
    // refused by the server (found live in T3 verification).
    allowLate: true,
    resubmissionAllowed: true,
  },
  {
    id: 'a5',
    title: 'AWS EC2 deployment report',
    subject: 'Cloud Computing',
    dueDate: '2026-05-08T23:59:00',
    description: 'Deploy a Node.js service to EC2 with autoscaling. Report due with screenshots.',
    allowLate: false,
    resubmissionAllowed: false,
  },
  {
    id: 'a6',
    title: 'OS scheduling case study',
    subject: 'System Programming',
    dueDate: '2026-05-04T23:59:00',
    description: 'Comparative case study of Linux CFS vs. Windows scheduler.',
    // Overdue in the seed — the demo's late-submission path (T2) is only
    // exercisable because this is true.
    allowLate: true,
    resubmissionAllowed: false,
  },
] as const

const SLOTS = [
  {
    day: 'Mon',
    start: '09:00',
    end: '10:00',
    subject: 'System Programming',
    faculty: 'Dr. Anjali Rao',
    room: '301',
    type: 'LECTURE',
  },
  {
    day: 'Mon',
    start: '10:00',
    end: '11:00',
    subject: 'Cryptography & Security',
    faculty: 'Prof. Vikram Joshi',
    room: '301',
    type: 'LECTURE',
  },
  {
    day: 'Mon',
    start: '11:15',
    end: '13:15',
    subject: 'System Programming Lab',
    faculty: 'Prof. Anjali Rao',
    room: 'Lab 4',
    type: 'LAB',
  },
  {
    day: 'Mon',
    start: '14:00',
    end: '15:00',
    subject: 'AI & Soft Computing',
    faculty: 'Prof. Rahul Iyer',
    room: '305',
    type: 'LECTURE',
  },
  {
    day: 'Tue',
    start: '09:00',
    end: '10:00',
    subject: 'Mobile Computing',
    faculty: 'Dr. Neha Sharma',
    room: '302',
    type: 'LECTURE',
  },
  {
    day: 'Tue',
    start: '10:00',
    end: '11:00',
    subject: 'Cloud Computing',
    faculty: 'Dr. Sara Khan',
    room: '302',
    type: 'LECTURE',
  },
  {
    day: 'Tue',
    start: '11:15',
    end: '13:15',
    subject: 'Cryptography Lab',
    faculty: 'Prof. Vikram Joshi',
    room: 'Lab 2',
    type: 'LAB',
  },
  {
    day: 'Tue',
    start: '14:00',
    end: '15:00',
    subject: 'AI & Soft Computing',
    faculty: 'Prof. Rahul Iyer',
    room: '305',
    type: 'LECTURE',
  },
  {
    day: 'Wed',
    start: '09:00',
    end: '10:00',
    subject: 'System Programming',
    faculty: 'Dr. Anjali Rao',
    room: '301',
    type: 'LECTURE',
  },
  {
    day: 'Wed',
    start: '10:00',
    end: '11:00',
    subject: 'Mobile Computing',
    faculty: 'Dr. Neha Sharma',
    room: '302',
    type: 'LECTURE',
  },
  {
    day: 'Wed',
    start: '11:15',
    end: '12:15',
    subject: 'Mentoring Hour',
    faculty: 'Dr. Sara Khan',
    room: '102',
    type: 'TUTORIAL',
  },
  {
    day: 'Wed',
    start: '14:00',
    end: '16:00',
    subject: 'Mobile Computing Lab',
    faculty: 'Dr. Neha Sharma',
    room: 'Lab 3',
    type: 'LAB',
  },
  {
    day: 'Thu',
    start: '09:00',
    end: '10:00',
    subject: 'Cloud Computing',
    faculty: 'Dr. Sara Khan',
    room: '302',
    type: 'LECTURE',
  },
  {
    day: 'Thu',
    start: '10:00',
    end: '11:00',
    subject: 'Cryptography & Security',
    faculty: 'Prof. Vikram Joshi',
    room: '301',
    type: 'LECTURE',
  },
  {
    day: 'Thu',
    start: '11:15',
    end: '13:15',
    subject: 'Cloud Lab',
    faculty: 'Dr. Sara Khan',
    room: 'Lab 1',
    type: 'LAB',
  },
  {
    day: 'Fri',
    start: '09:00',
    end: '10:00',
    subject: 'AI & Soft Computing',
    faculty: 'Prof. Rahul Iyer',
    room: '305',
    type: 'LECTURE',
  },
  {
    day: 'Fri',
    start: '10:00',
    end: '11:00',
    subject: 'System Programming',
    faculty: 'Dr. Anjali Rao',
    room: '301',
    type: 'LECTURE',
  },
  {
    day: 'Fri',
    start: '11:15',
    end: '13:15',
    subject: 'AI Lab',
    faculty: 'Prof. Rahul Iyer',
    room: 'Lab 5',
    type: 'LAB',
  },
  {
    day: 'Fri',
    start: '14:00',
    end: '15:00',
    subject: 'Tutorial',
    faculty: 'Class teacher',
    room: '301',
    type: 'TUTORIAL',
  },
  {
    day: 'Sat',
    start: '09:00',
    end: '12:00',
    subject: 'Project Review',
    faculty: 'Mentor pool',
    room: 'Seminar Hall',
    type: 'TUTORIAL',
  },
] as const

const NOTES = [
  {
    title: 'Lex & Yacc cheat-sheet',
    subject: 'System Programming',
    size: '1.2 MB',
    by: 'aarav.mehta@vesit.edu.in',
    at: '2026-05-12',
    pages: 6,
    type: 'pdf',
  },
  {
    title: 'AES round-by-round walkthrough',
    subject: 'Cryptography & Security',
    size: '2.8 MB',
    by: 'riya.kapoor@vesit.edu.in',
    at: '2026-05-10',
    pages: 14,
    type: 'pdf',
  },
  {
    title: 'Genetic algorithms — slides',
    subject: 'AI & Soft Computing',
    size: '4.5 MB',
    by: 'rahul.iyer@vesit.edu.in',
    at: '2026-05-08',
    pages: 32,
    type: 'slides',
  },
  {
    title: 'Android sensor APIs reference',
    subject: 'Mobile Computing',
    size: '0.8 MB',
    by: 'aarav.mehta@vesit.edu.in',
    at: '2026-05-07',
    pages: 4,
    type: 'doc',
  },
  {
    title: 'AWS networking primer',
    subject: 'Cloud Computing',
    size: '3.1 MB',
    by: 'karan.shah@vesit.edu.in',
    at: '2026-05-05',
    pages: 22,
    type: 'pdf',
  },
  {
    title: 'Number theory revision sheet',
    subject: 'Cryptography & Security',
    size: '0.5 MB',
    by: 'aarav.mehta@vesit.edu.in',
    at: '2026-05-03',
    pages: 3,
    type: 'pdf',
  },
  {
    title: 'CPU scheduling algorithms',
    subject: 'System Programming',
    size: '1.7 MB',
    by: 'sahil.joshi@vesit.edu.in',
    at: '2026-05-02',
    pages: 11,
    type: 'pdf',
  },
  {
    title: 'IPC and signals — slides',
    subject: 'System Programming',
    size: '5.0 MB',
    by: 'anjali.rao@vesit.edu.in',
    at: '2026-04-30',
    pages: 28,
    type: 'slides',
  },
] as const

const COMPLAINTS = [
  {
    number: 'CMP-2031',
    subject: 'Wi-Fi disconnects in Block C',
    category: 'INFRASTRUCTURE',
    status: 'IN_PROGRESS',
    priority: 'HIGH',
    raisedAt: '2026-05-15T11:20:00',
    lastUpdate: '2026-05-16T09:00:00',
    description: 'Wi-Fi keeps dropping every 10 minutes in rooms 401-415 of Block C since Monday.',
  },
  {
    number: 'CMP-2030',
    subject: 'Mess menu repeating',
    category: 'MESS',
    status: 'OPEN',
    priority: 'MEDIUM',
    raisedAt: '2026-05-14T19:40:00',
    lastUpdate: '2026-05-14T19:40:00',
    description: 'The same menu is being repeated for breakfast 4 days a week.',
  },
  {
    number: 'CMP-2029',
    subject: 'Lab 4 projector not working',
    category: 'INFRASTRUCTURE',
    status: 'RESOLVED',
    priority: 'MEDIUM',
    raisedAt: '2026-05-10T14:00:00',
    lastUpdate: '2026-05-12T16:30:00',
    description: 'Projector in Lab 4 has stopped responding to HDMI input.',
  },
  {
    number: 'CMP-2028',
    subject: 'Re-evaluation form lost in transit',
    category: 'ACADEMIC',
    status: 'CLOSED',
    priority: 'LOW',
    raisedAt: '2026-04-29T10:10:00',
    lastUpdate: '2026-05-04T11:00:00',
    description: 'Submitted re-evaluation form on 25 Apr but it has not been logged.',
  },
  {
    number: 'CMP-2027',
    subject: 'Hot water not available in mornings',
    category: 'HOSTEL',
    status: 'IN_PROGRESS',
    priority: 'HIGH',
    raisedAt: '2026-04-26T07:55:00',
    lastUpdate: '2026-05-15T10:30:00',
    description: 'Geyser in Block C has not been working before 8 AM since 22 Apr.',
  },
] as const

const ANNOUNCEMENTS = [
  {
    title: 'Hackathon registration is now open',
    body: 'Register your team of 4 for VESIT Hackfest 2026 by 18 May. Prize pool worth ₹2 lakhs.',
    category: 'EVENT',
    at: '2026-05-16T10:30:00',
    pinned: true,
  },
  {
    title: 'Semester 6 datesheet released',
    body: 'Final datesheet for end-semester exams has been published. Please verify your hall ticket.',
    category: 'ACADEMIC',
    at: '2026-05-15T15:00:00',
    pinned: true,
  },
  {
    title: 'TCS recruitment drive — 22 May',
    body: 'On-campus drive for TCS Digital. Eligibility: CGPA ≥ 7.0, no active backlogs.',
    category: 'PLACEMENT',
    at: '2026-05-14T09:15:00',
    pinned: false,
  },
  {
    title: 'Library timings extended for exam week',
    body: 'The library will remain open from 8:00 AM to 11:00 PM during the exam week.',
    category: 'ADMIN',
    at: '2026-05-13T18:45:00',
    pinned: false,
  },
  {
    title: 'Mid-sem feedback window closes Friday',
    body: 'Submit your faculty feedback before Friday — it takes less than 2 minutes per subject.',
    category: 'ADMIN',
    at: '2026-05-12T08:00:00',
    pinned: false,
  },
] as const

const NOTIFICATIONS = [
  {
    title: 'Cloud Computing attendance below 75%',
    body: 'You have attended 20 of 36 classes (55%). Improve attendance to remain eligible for exams.',
    type: 'ATTENDANCE',
    at: '2026-05-16T08:30:00',
    unread: true,
  },
  {
    title: 'Assignment submitted: Genetic algorithm for TSP',
    body: 'Your submission has been recorded. Awaiting evaluation.',
    type: 'ASSIGNMENT',
    at: '2026-05-15T22:14:00',
    unread: true,
  },
  {
    title: 'Reminder — System Programming exam in 5 days',
    body: 'Your exam is on 21 May, 10:00 AM at Hall A · 312.',
    type: 'EXAM',
    at: '2026-05-15T07:00:00',
    unread: true,
  },
  {
    title: 'Complaint update — CMP-2031',
    body: 'Network team replied: a new access point will be installed by Friday.',
    type: 'COMPLAINT',
    at: '2026-05-14T18:21:00',
    unread: true,
  },
  {
    title: 'New announcement — Hackathon registration',
    body: 'VESIT Hackfest 2026 registration is now open. Submit your team by 18 May.',
    type: 'ANNOUNCEMENT',
    at: '2026-05-14T10:30:00',
    unread: true,
  },
  {
    title: 'Grade released — AWS EC2 deployment report',
    body: 'You have been awarded grade A. Detailed feedback available on the assignment page.',
    type: 'ASSIGNMENT',
    at: '2026-05-12T13:10:00',
    unread: false,
  },
  {
    title: 'Library book due tomorrow',
    body: '"Operating Systems — Tanenbaum" is due on 17 May. Renew or return to avoid fine.',
    type: 'ANNOUNCEMENT',
    at: '2026-05-11T09:00:00',
    unread: false,
  },
] as const

const NOTE_TYPE_BY_KEY: Record<'pdf' | 'doc' | 'slides', NoteType> = {
  pdf: NoteType.PDF,
  doc: NoteType.DOC,
  slides: NoteType.SLIDES,
}

const MIME_BY_TYPE: Record<'pdf' | 'doc' | 'slides', string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  slides: 'application/vnd.ms-powerpoint',
}

// Weekday dates (Mon-Fri) starting 2026-01-05, used for attendance sessions.
function weekdays(count: number): Date[] {
  const out: Date[] = []
  const d = new Date('2026-01-05T09:00:00')
  while (out.length < count) {
    const day = d.getDay()
    if (day !== 0 && day !== 6) out.push(new Date(d))
    d.setDate(d.getDate() + 1)
  }
  return out
}

// ---------------------------------------------------------------------------
// Seed context — ids threaded through the helpers
// ---------------------------------------------------------------------------

type SeedCtx = {
  collegeId: string
  departmentId: string
  batchId: string
  sectionId: string
  termId: string
  adminId: string
  facultyByName: Map<string, string>
  studentByEmail: Map<string, string>
  subjectByCode: Map<string, string>
  subjectByName: Map<string, string>
  aaravId: string
}

// Resolve a faculty display name to its seeded user id. Throws a readable
// error instead of passing `undefined` into Prisma, which fails deep inside
// an upsert with "Argument `facultyId` is missing". Seed data must only name
// faculty listed in FACULTY.
function requireFacultyId(ctx: SeedCtx, name: string, where: string): string {
  const id = ctx.facultyByName.get(name)
  if (!id) {
    throw new Error(
      `Seed data error: ${where} names unknown faculty "${name}" — add them to FACULTY or fix the name.`,
    )
  }
  return id
}

async function seedCollege() {
  return prisma.college.upsert({
    where: { slug: 'vesit' },
    update: {
      name: "Vivekanand Education Society's Institute of Technology",
      status: 'ACTIVE',
      attendanceThreshold: 75,
    },
    create: {
      slug: 'vesit',
      name: "Vivekanand Education Society's Institute of Technology",
      domain: 'vesit.edu.in',
      status: 'ACTIVE',
      attendanceThreshold: 75,
      gradingScale: 'CGPA_10',
    },
  })
}

async function seedStructure(collegeId: string) {
  const department = await prisma.department.upsert({
    where: { collegeId_code: { collegeId, code: 'COMP' } },
    update: {},
    create: { collegeId, name: 'Computer Engineering', code: 'COMP' },
  })

  const programme = await prisma.programme.upsert({
    where: { collegeId_code: { collegeId, code: 'BE-COMP' } },
    update: {},
    create: {
      collegeId,
      departmentId: department.id,
      name: 'B.E. Computer Engineering',
      code: 'BE-COMP',
      durationYears: 4,
    },
  })

  const batch = await prisma.batch.upsert({
    where: {
      collegeId_programmeId_name: { collegeId, programmeId: programme.id, name: '2021-2025' },
    },
    update: {},
    create: {
      collegeId,
      programmeId: programme.id,
      name: '2021-2025',
      startYear: 2021,
      endYear: 2025,
    },
  })

  const section = await prisma.section.upsert({
    where: { collegeId_batchId_name: { collegeId, batchId: batch.id, name: 'A' } },
    update: {},
    create: { collegeId, batchId: batch.id, name: 'A' },
  })

  const term = await prisma.term.upsert({
    where: { collegeId_name: { collegeId, name: 'Semester 6' } },
    update: { isActive: true },
    create: {
      collegeId,
      name: 'Semester 6',
      type: 'SEMESTER',
      startDate: new Date('2026-01-05'),
      endDate: new Date('2026-06-15'),
      isActive: true,
    },
  })

  return { departmentId: department.id, batchId: batch.id, sectionId: section.id, termId: term.id }
}

// Better Auth's email+password stores the password hash on the Account row
// (providerId 'credential'), not on User.passwordHash. The seed uses the SAME
// bcrypt hash as User.passwordHash, because better-auth is configured with
// bcrypt hash/verify (see src/lib/auth.ts) — so the documented demo password
// signs in through better-auth. There is no unique key on
// (providerId, userId), so look up first, then create or update.
async function upsertCredentialAccount(userId: string, passwordHash: string) {
  const existing = await prisma.account.findFirst({
    where: { providerId: 'credential', userId },
  })
  if (existing) {
    await prisma.account.update({
      where: { id: existing.id },
      data: { password: passwordHash },
    })
  } else {
    await prisma.account.create({
      data: {
        accountId: userId,
        providerId: 'credential',
        userId,
        password: passwordHash,
      },
    })
  }
}

async function seedUsers(ctx: SeedCtx, passwordHash: string) {
  const facultyByName = new Map<string, string>()
  for (const f of FACULTY) {
    const user = await prisma.user.upsert({
      where: { collegeId_email: { collegeId: ctx.collegeId, email: f.email } },
      update: { name: f.name, passwordHash, isActive: true },
      create: {
        collegeId: ctx.collegeId,
        email: f.email,
        passwordHash,
        name: f.name,
        departmentId: ctx.departmentId,
        emailVerified: true,
      },
    })
    facultyByName.set(f.name, user.id)
    await upsertCredentialAccount(user.id, passwordHash)
    await prisma.userRole.upsert({
      where: {
        userId_role_collegeId: { userId: user.id, role: Role.FACULTY, collegeId: ctx.collegeId },
      },
      update: {},
      create: { collegeId: ctx.collegeId, userId: user.id, role: Role.FACULTY },
    })
  }

  const studentByEmail = new Map<string, string>()
  for (const s of STUDENTS) {
    const user = await prisma.user.upsert({
      where: { collegeId_email: { collegeId: ctx.collegeId, email: s.email } },
      update: { name: s.name, passwordHash, isActive: true },
      create: {
        collegeId: ctx.collegeId,
        email: s.email,
        passwordHash,
        name: s.name,
        rollNumber: s.rollNumber,
        phone: 'phone' in s ? s.phone : undefined,
        address: 'address' in s ? s.address : undefined,
        departmentId: ctx.departmentId,
        emailVerified: true,
      },
    })
    studentByEmail.set(s.email, user.id)
    await upsertCredentialAccount(user.id, passwordHash)
    await prisma.userRole.upsert({
      where: {
        userId_role_collegeId: { userId: user.id, role: Role.STUDENT, collegeId: ctx.collegeId },
      },
      update: {},
      create: { collegeId: ctx.collegeId, userId: user.id, role: Role.STUDENT },
    })
  }

  const admin = await prisma.user.upsert({
    where: { collegeId_email: { collegeId: ctx.collegeId, email: 'admin@vesit.edu.in' } },
    update: { passwordHash, isActive: true },
    create: {
      collegeId: ctx.collegeId,
      email: 'admin@vesit.edu.in',
      passwordHash,
      name: 'VESIT Admin',
      emailVerified: true,
    },
  })
  await upsertCredentialAccount(admin.id, passwordHash)
  await prisma.userRole.upsert({
    where: {
      userId_role_collegeId: {
        userId: admin.id,
        role: Role.COLLEGE_ADMIN,
        collegeId: ctx.collegeId,
      },
    },
    update: {},
    create: { collegeId: ctx.collegeId, userId: admin.id, role: Role.COLLEGE_ADMIN },
  })

  // Head of Department for COMP (Phase 2, F1): HOD role only, no
  // faculty assignments of their own — HoD scope is the department's
  // assignments (view-only for other faculty's sessions), so the
  // HoD views are exercisable live without a teaching load.
  const hod = await prisma.user.upsert({
    where: { collegeId_email: { collegeId: ctx.collegeId, email: 'hod@vesit.edu.in' } },
    update: { name: 'Dr. Kavita Deshmukh', passwordHash, isActive: true },
    create: {
      collegeId: ctx.collegeId,
      email: 'hod@vesit.edu.in',
      passwordHash,
      name: 'Dr. Kavita Deshmukh',
      departmentId: ctx.departmentId,
      emailVerified: true,
    },
  })
  await upsertCredentialAccount(hod.id, passwordHash)
  await prisma.userRole.upsert({
    where: {
      userId_role_collegeId: { userId: hod.id, role: Role.HOD, collegeId: ctx.collegeId },
    },
    update: {},
    create: { collegeId: ctx.collegeId, userId: hod.id, role: Role.HOD },
  })

  // Platform super-admin belongs to no college (collegeId null).
  let superAdmin = await prisma.user.findFirst({
    where: { email: 'platform@collegecompanion.app', collegeId: null },
  })
  if (!superAdmin) {
    superAdmin = await prisma.user.create({
      data: {
        collegeId: null,
        email: 'platform@collegecompanion.app',
        passwordHash,
        name: 'Platform Admin',
        emailVerified: true,
      },
    })
  }
  await upsertCredentialAccount(superAdmin.id, passwordHash)
  const superRole = await prisma.userRole.findFirst({
    where: { userId: superAdmin.id, role: Role.SUPER_ADMIN, collegeId: null },
  })
  if (!superRole) {
    await prisma.userRole.create({
      data: { collegeId: null, userId: superAdmin.id, role: Role.SUPER_ADMIN },
    })
  }

  return {
    facultyByName,
    studentByEmail,
    adminId: admin.id,
    aaravId: studentByEmail.get('aarav.mehta@vesit.edu.in') as string,
  }
}

async function seedSubjects(ctx: SeedCtx) {
  const subjectByCode = new Map<string, string>()
  const subjectByName = new Map(SUBJECTS.map((s) => [s.name, s.code]))
  for (const s of SUBJECTS) {
    const facultyId = requireFacultyId(ctx, s.faculty, `subject ${s.code}`)
    const subject = await prisma.subject.upsert({
      where: {
        collegeId_termId_code: { collegeId: ctx.collegeId, termId: ctx.termId, code: s.code },
      },
      update: { name: s.name, color: s.color, credits: s.credits },
      create: {
        collegeId: ctx.collegeId,
        departmentId: ctx.departmentId,
        termId: ctx.termId,
        code: s.code,
        name: s.name,
        color: s.color,
        credits: s.credits,
      },
    })
    subjectByCode.set(s.code, subject.id)
    await prisma.facultyAssignment.upsert({
      where: {
        facultyId_subjectId_sectionId_termId: {
          facultyId,
          subjectId: subject.id,
          sectionId: ctx.sectionId,
          termId: ctx.termId,
        },
      },
      update: {},
      create: {
        collegeId: ctx.collegeId,
        facultyId,
        subjectId: subject.id,
        sectionId: ctx.sectionId,
        termId: ctx.termId,
      },
    })
    for (const studentId of ctx.studentByEmail.values()) {
      await prisma.enrolment.upsert({
        where: {
          studentId_subjectId_termId: { studentId, subjectId: subject.id, termId: ctx.termId },
        },
        update: { status: 'ACTIVE' },
        create: {
          collegeId: ctx.collegeId,
          studentId,
          subjectId: subject.id,
          sectionId: ctx.sectionId,
          batchId: ctx.batchId,
          termId: ctx.termId,
          status: 'ACTIVE',
        },
      })
    }
  }
  return { subjectByCode, subjectByName }
}

async function resetTransactionalData(collegeId: string) {
  // Scoped to this college only. Order respects foreign keys.
  await prisma.notification.deleteMany({ where: { collegeId } })
  await prisma.auditLog.deleteMany({ where: { collegeId } })
  await prisma.complaintHistory.deleteMany({ where: { collegeId } })
  await prisma.complaintReply.deleteMany({ where: { collegeId } })
  await prisma.complaint.deleteMany({ where: { collegeId } })
  await prisma.grade.deleteMany({ where: { collegeId } })
  await prisma.submission.deleteMany({ where: { collegeId } })
  await prisma.attendanceRecord.deleteMany({ where: { collegeId } })
  await prisma.attendanceSession.deleteMany({ where: { collegeId } })
  await prisma.note.deleteMany({ where: { collegeId } })
  await prisma.file.deleteMany({ where: { collegeId } })
  await prisma.timetableSlot.deleteMany({ where: { collegeId } })
  await prisma.assignment.deleteMany({ where: { collegeId } })
  await prisma.announcement.deleteMany({ where: { collegeId } })
  await prisma.invoice.deleteMany({ where: { collegeId } })
  await prisma.importJob.deleteMany({ where: { collegeId } })
  await prisma.subscription.deleteMany({ where: { collegeId } })
}

async function seedAttendance(ctx: SeedCtx) {
  const sessionRows: {
    id: string
    collegeId: string
    subjectId: string
    sectionId: string
    termId: string
    markedById: string
    heldAt: Date
  }[] = []
  const recordRows: {
    id: string
    collegeId: string
    sessionId: string
    studentId: string
    status: 'PRESENT' | 'ABSENT'
    markedById: string
  }[] = []
  for (const s of SUBJECTS) {
    const subjectId = ctx.subjectByCode.get(s.code) as string
    const facultyId = requireFacultyId(ctx, s.faculty, `attendance for subject ${s.code}`)
    const dates = weekdays(s.total)
    for (let i = 0; i < s.total; i++) {
      const sessionId = `seed-att-${s.code}-${i + 1}`
      sessionRows.push({
        id: sessionId,
        collegeId: ctx.collegeId,
        subjectId,
        sectionId: ctx.sectionId,
        termId: ctx.termId,
        markedById: facultyId,
        heldAt: dates[i],
      })
      for (const studentId of ctx.studentByEmail.values()) {
        const present = studentId === ctx.aaravId ? i < s.attended : true
        recordRows.push({
          id: `seed-attrec-${s.code}-${i + 1}-${studentId.slice(-6)}`,
          collegeId: ctx.collegeId,
          sessionId,
          studentId,
          status: present ? 'PRESENT' : 'ABSENT',
          markedById: facultyId,
        })
      }
    }
  }
  await prisma.attendanceSession.createMany({ data: sessionRows })
  await prisma.attendanceRecord.createMany({ data: recordRows })
  return { sessions: sessionRows.length, records: recordRows.length }
}

async function seedAssignments(ctx: SeedCtx) {
  const assignmentIdByKey = new Map<string, string>()
  for (const a of ASSIGNMENTS) {
    const code = ctx.subjectByName.get(a.subject) as string
    const subject = SUBJECTS.find((s) => s.code === code)
    if (!subject) {
      throw new Error(
        `Seed data error: assignment "${a.title}" names unknown subject "${a.subject}".`,
      )
    }
    const row = await prisma.assignment.create({
      data: {
        collegeId: ctx.collegeId,
        subjectId: ctx.subjectByCode.get(code) as string,
        sectionId: ctx.sectionId,
        termId: ctx.termId,
        title: a.title,
        description: a.description,
        dueDate: new Date(a.dueDate),
        totalMarks: 100,
        allowLate: a.allowLate,
        resubmissionAllowed: a.resubmissionAllowed,
        status: 'PUBLISHED',
        createdById: requireFacultyId(ctx, subject.faculty, `assignment "${a.title}"`),
      },
    })
    assignmentIdByKey.set(a.id, row.id)
  }
  await prisma.submission.create({
    data: {
      collegeId: ctx.collegeId,
      assignmentId: assignmentIdByKey.get('a4') as string,
      studentId: ctx.aaravId,
      submittedAt: new Date('2026-05-11T21:30:00'),
      isLate: false,
    },
  })
  const sub5 = await prisma.submission.create({
    data: {
      collegeId: ctx.collegeId,
      assignmentId: assignmentIdByKey.get('a5') as string,
      studentId: ctx.aaravId,
      submittedAt: new Date('2026-05-07T18:00:00'),
      isLate: false,
    },
  })
  await prisma.grade.create({
    data: {
      collegeId: ctx.collegeId,
      submissionId: sub5.id,
      gradeLetter: 'A',
      feedback: 'Well-structured report with clear autoscaling diagrams.',
      released: true,
      gradedById: ctx.facultyByName.get('Dr. Sara Khan') as string,
    },
  })
}

async function seedTimetable(ctx: SeedCtx) {
  const dayIndex: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5 }
  const labSubject: Record<string, string> = {
    'System Programming Lab': 'CSL601',
    'Cryptography Lab': 'CSC602',
    'Mobile Computing Lab': 'CSC603',
    'Cloud Lab': 'CSDLO601',
    'AI Lab': 'CSC604',
  }
  for (const slot of SLOTS) {
    const code = ctx.subjectByName.get(slot.subject) ?? labSubject[slot.subject]
    await prisma.timetableSlot.create({
      data: {
        collegeId: ctx.collegeId,
        termId: ctx.termId,
        sectionId: ctx.sectionId,
        subjectId: code ? ctx.subjectByCode.get(code) : null,
        facultyId: ctx.facultyByName.get(slot.faculty) ?? null,
        title: code ? null : slot.subject,
        dayOfWeek: dayIndex[slot.day],
        startTime: slot.start,
        endTime: slot.end,
        room: slot.room,
        type: slot.type as SlotType,
      },
    })
  }
}

async function seedNotes(ctx: SeedCtx) {
  for (let i = 0; i < NOTES.length; i++) {
    const n = NOTES[i]
    const code = ctx.subjectByName.get(n.subject) as string
    const uploaderId =
      ctx.studentByEmail.get(n.by) ??
      ctx.facultyByName.get(FACULTY.find((f) => f.email === n.by)?.name as string)
    const file = await prisma.file.create({
      data: {
        collegeId: ctx.collegeId,
        ownerId: uploaderId as string,
        storageKey: `demo/vesit/notes/note${i + 1}.${n.type === 'slides' ? 'pptx' : n.type}`,
        fileName: `${n.title}.${n.type === 'slides' ? 'pptx' : n.type}`,
        mimeType: MIME_BY_TYPE[n.type],
        sizeBytes: Math.round(parseFloat(n.size) * 1024 * 1024),
        visibility: 'SECTION',
        subjectId: ctx.subjectByCode.get(code) as string,
        sectionId: ctx.sectionId,
      },
    })
    await prisma.note.create({
      data: {
        collegeId: ctx.collegeId,
        title: n.title,
        subjectId: ctx.subjectByCode.get(code) as string,
        fileId: file.id,
        uploadedById: uploaderId as string,
        type: NOTE_TYPE_BY_KEY[n.type],
        pages: n.pages,
        visibility: 'SECTION',
        createdAt: new Date(n.at),
      },
    })
  }
}

async function seedComplaints(ctx: SeedCtx) {
  for (const c of COMPLAINTS) {
    const status = ComplaintStatus[c.status as keyof typeof ComplaintStatus]
    const row = await prisma.complaint.create({
      data: {
        collegeId: ctx.collegeId,
        complaintNumber: c.number,
        raisedById: ctx.aaravId,
        assignedToId: c.status === 'OPEN' ? null : ctx.adminId,
        category: ComplaintCategory[c.category as keyof typeof ComplaintCategory],
        status,
        priority: ComplaintPriority[c.priority as keyof typeof ComplaintPriority],
        subject: c.subject,
        description: c.description,
        createdAt: new Date(c.raisedAt),
        updatedAt: new Date(c.lastUpdate),
      },
    })
    await prisma.complaintHistory.create({
      data: {
        collegeId: ctx.collegeId,
        complaintId: row.id,
        actorId: ctx.aaravId,
        action: ComplaintHistoryAction.FILED,
        toStatus: status,
        createdAt: new Date(c.raisedAt),
      },
    })
    if (c.status !== 'OPEN') {
      await prisma.complaintHistory.create({
        data: {
          collegeId: ctx.collegeId,
          complaintId: row.id,
          actorId: ctx.adminId,
          action: ComplaintHistoryAction.STATUS_CHANGED,
          fromStatus: ComplaintStatus.OPEN,
          toStatus: status,
          createdAt: new Date(c.lastUpdate),
        },
      })
    }
    if (c.number === 'CMP-2031') {
      await prisma.complaintReply.create({
        data: {
          collegeId: ctx.collegeId,
          complaintId: row.id,
          authorId: ctx.adminId,
          body: 'Network team replied: a new access point will be installed by Friday.',
          isInternal: false,
          createdAt: new Date('2026-05-14T18:21:00'),
        },
      })
    }
  }
}

async function seedAnnouncements(ctx: SeedCtx) {
  for (const a of ANNOUNCEMENTS) {
    await prisma.announcement.create({
      data: {
        collegeId: ctx.collegeId,
        title: a.title,
        body: a.body,
        category: AnnouncementCategory[a.category as keyof typeof AnnouncementCategory],
        postedById: ctx.adminId,
        pinned: a.pinned,
        createdAt: new Date(a.at),
      },
    })
  }
}

async function seedNotifications(ctx: SeedCtx) {
  for (const n of NOTIFICATIONS) {
    await prisma.notification.create({
      data: {
        collegeId: ctx.collegeId,
        userId: ctx.aaravId,
        title: n.title,
        body: n.body,
        type: NotificationType[n.type as keyof typeof NotificationType],
        isRead: !n.unread,
        readAt: n.unread ? null : new Date(n.at),
        createdAt: new Date(n.at),
      },
    })
  }
}

async function seedBilling(ctx: SeedCtx) {
  const subscription = await prisma.subscription.create({
    data: {
      collegeId: ctx.collegeId,
      // VESIT is the demo/verification tenant: PRO + AI on so plan
      // gates (Phase 5, E1) never remove features under test.
      plan: 'PRO',
      status: 'ACTIVE',
      studentLimit: 500,
      storageLimitMb: 1024,
      aiEnabled: true,
      aiDailyCap: 100,
      currentPeriodStart: new Date('2026-01-01'),
      currentPeriodEnd: new Date('2026-12-31'),
    },
  })
  await prisma.invoice.create({
    data: {
      collegeId: ctx.collegeId,
      subscriptionId: subscription.id,
      invoiceNumber: 'CC-2026-0001',
      plan: 'PRO',
      studentCount: 10,
      // Flat Pro price ₹1,49,999 + 18% GST (CGST/SGST, Maharashtra).
      amountPaise: 17699882,
      subtotalPaise: 14999900,
      cgstPaise: 1349991,
      sgstPaise: 1349991,
      gstAmountPaise: 2699982,
      currency: 'INR',
      status: 'PAID',
      issuedAt: new Date('2026-01-01'),
      paidAt: new Date('2026-01-02'),
    },
  })
  await prisma.importJob.create({
    data: {
      collegeId: ctx.collegeId,
      type: 'STUDENTS',
      fileName: 'students-sem6-template.csv',
      status: 'COMPLETED',
      totalRows: 4,
      successRows: 4,
      errorRows: 0,
      createdById: ctx.adminId,
    },
  })
  await prisma.auditLog.create({
    data: {
      collegeId: ctx.collegeId,
      actorId: null,
      action: 'SEED',
      entityType: 'College',
      entityId: ctx.collegeId,
      newValue: { seed: 'demo college vesit', note: 'Demo data only' },
    },
  })
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(demoPassword, 10)

  const college = await seedCollege()
  const ctx: SeedCtx = {
    collegeId: college.id,
    departmentId: '',
    batchId: '',
    sectionId: '',
    termId: '',
    adminId: '',
    facultyByName: new Map(),
    studentByEmail: new Map(),
    subjectByCode: new Map(),
    subjectByName: new Map(),
    aaravId: '',
  }
  Object.assign(ctx, await seedStructure(college.id))
  Object.assign(ctx, await seedUsers(ctx, passwordHash))
  Object.assign(ctx, await seedSubjects(ctx))
  await resetTransactionalData(ctx.collegeId)
  const attendance = await seedAttendance(ctx)
  await seedAssignments(ctx)
  await seedTimetable(ctx)
  await seedNotes(ctx)
  await seedComplaints(ctx)
  await seedAnnouncements(ctx)
  await seedNotifications(ctx)
  await seedBilling(ctx)
  // Phase 5, E2: separate demo tenant (fake @demo.example data) for
  // sales demos, resettable from the platform console. VESIT above
  // stays the verification tenant.
  await ensureDemoCollege(prisma, passwordHash)

  // Logins only — never the password.
  console.log('Seed complete: demo college VESIT')
  console.log(
    `  subjects: ${SUBJECTS.length}, attendance sessions: ${attendance.sessions}, attendance records: ${attendance.records}`,
  )
  console.log(
    '  demo logins: aarav.mehta@vesit.edu.in, admin@vesit.edu.in, admin@demo.example (demo college)',
  )
  console.log('  (demo password comes from SEED_DEMO_PASSWORD — rotate it before any real use)')
}

main()
  .catch((e) => {
    console.error('Seed failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
