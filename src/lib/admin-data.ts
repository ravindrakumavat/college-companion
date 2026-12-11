import 'server-only'

import { cache } from 'react'

import { prisma } from './prisma'
import type { AuthContext } from './auth-server'
import { getCollegeSettings } from './college-settings'
import { PLACEHOLDER_STORAGE_KEY_PREFIX } from './files/storage'
import { paginate, parseEnumParam, parsePageParam } from './student-data'
import type { Role } from '@prisma/client'

// Admin data-access layer (Phase 2, A1 + A2). Mirrors the Phase 1
// getStudentScope / F1 getFacultyScope pattern: ONE place where admin
// pages read data — every query is scoped by college_id. College
// admins see their whole college; HoD sees their department's
// structure read-only. Super-admins belong to no college and get no
// scope here at all (S1 impersonation is the only way in — not built
// yet — so they see the AdminOnlyNotice, never college data).
//
// A1 (structure CRUD + dashboard) and A2 (user management +
// promotion) both created this file on their own branches; the two
// versions are union-merged here — A1's scope/dashboard/structure
// loaders above, A2's user loaders below. The user loaders import
// paginate / parseEnumParam / parsePageParam from student-data, which
// already imports getAdminScope from here: a static import cycle,
// safe because neither file dereferences the other at module-eval
// time (same justification as the auth <-> impersonation cycle).

// ---------------------------------------------------------------------------
// Scope — the admin's college, and the HoD's department.
// ---------------------------------------------------------------------------

export type AdminScope = {
  collegeId: string
  collegeName: string
  /** The HoD's department; null for college admins (college-wide). */
  department: { id: string; name: string } | null
  isHod: boolean
  /** False for HoD — they see the structure page read-only. */
  canWrite: boolean
}

export const getAdminScope = cache(async (ctx: AuthContext): Promise<AdminScope | null> => {
  const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
  const isHod = ctx.roles.includes('HOD')
  if ((!isAdmin && !isHod) || !ctx.collegeId) return null
  const collegeId = ctx.collegeId

  const [college, user] = await Promise.all([
    prisma.college.findUnique({ where: { id: collegeId }, select: { name: true } }),
    prisma.user.findUnique({
      where: { id: ctx.user.id },
      select: { departmentId: true },
    }),
  ])
  if (!college) return null

  let department: { id: string; name: string } | null = null
  if (isHod && user?.departmentId) {
    const row = await prisma.department.findFirst({
      where: { id: user.departmentId, collegeId },
      select: { id: true, name: true },
    })
    department = row ?? null
  }

  return {
    collegeId,
    collegeName: college.name,
    department,
    isHod: !isAdmin && isHod,
    canWrite: isAdmin,
  }
})

// ---------------------------------------------------------------------------
// Dashboard — college counts, pending items, storage, subscription.
// ---------------------------------------------------------------------------

export type AdminDashboardData = {
  collegeName: string
  collegeStatus: string
  activeTerm: { id: string; name: string; startDate: string; endDate: string } | null
  counts: { students: number; faculty: number; subjects: number }
  /** Subjects are counted in the active term — that is the term the
   * admin is running. The hint on the card names it. */
  subjectsTermName: string | null
  unassignedComplaints: {
    id: string
    complaintNumber: string
    subject: string
    category: string
    createdAt: string
  }[]
  unassignedComplaintCount: number
  recentImports: {
    id: string
    type: string
    fileName: string
    status: string
    totalRows: number
    successRows: number
    errorRows: number
    createdAt: string
  }[]
  storage: { usedBytes: number; quotaBytes: number }
  subscription: {
    plan: string
    status: string
    currentPeriodEnd: string | null
    studentLimit: number | null
  } | null
}

export async function getAdminDashboardData(scope: AdminScope): Promise<AdminDashboardData> {
  const collegeId = scope.collegeId
  const [college, term, subscription, settings, used] = await Promise.all([
    prisma.college.findUnique({
      where: { id: collegeId },
      select: { status: true },
    }),
    prisma.term.findFirst({
      where: { collegeId, isActive: true },
      select: { id: true, name: true, startDate: true, endDate: true },
    }),
    prisma.subscription.findUnique({
      where: { collegeId },
      select: { plan: true, status: true, currentPeriodEnd: true, studentLimit: true },
    }),
    getCollegeSettings(collegeId),
    prisma.file.aggregate({
      // Seeded demo files carry placeholder storage keys and occupy
      // zero Blob bytes, so they must not count against the quota —
      // same filter as the quota check in files/quota.ts.
      where: {
        collegeId,
        deletedAt: null,
        NOT: { storageKey: { startsWith: PLACEHOLDER_STORAGE_KEY_PREFIX } },
      },
      _sum: { sizeBytes: true },
    }),
  ])

  const [
    students,
    faculty,
    subjects,
    unassignedComplaintCount,
    unassignedComplaints,
    recentImports,
  ] = await Promise.all([
    prisma.user.count({
      where: {
        collegeId,
        deletedAt: null,
        roles: { some: { role: 'STUDENT', collegeId } },
      },
    }),
    prisma.user.count({
      where: {
        collegeId,
        deletedAt: null,
        roles: { some: { role: 'FACULTY', collegeId } },
      },
    }),
    term ? prisma.subject.count({ where: { collegeId, termId: term.id } }) : Promise.resolve(0),
    prisma.complaint.count({
      where: { collegeId, status: 'OPEN', assignedToId: null, deletedAt: null },
    }),
    prisma.complaint.findMany({
      where: { collegeId, status: 'OPEN', assignedToId: null, deletedAt: null },
      select: { id: true, complaintNumber: true, subject: true, category: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    prisma.importJob.findMany({
      where: { collegeId },
      select: {
        id: true,
        type: true,
        fileName: true,
        status: true,
        totalRows: true,
        successRows: true,
        errorRows: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ])

  return {
    collegeName: scope.collegeName,
    collegeStatus: college?.status ?? 'TRIAL',
    activeTerm: term
      ? {
          id: term.id,
          name: term.name,
          startDate: term.startDate.toISOString(),
          endDate: term.endDate.toISOString(),
        }
      : null,
    counts: { students, faculty, subjects },
    subjectsTermName: term?.name ?? null,
    unassignedComplaints: unassignedComplaints.map((c) => ({
      id: c.id,
      complaintNumber: c.complaintNumber,
      subject: c.subject,
      category: c.category,
      createdAt: c.createdAt.toISOString(),
    })),
    unassignedComplaintCount,
    recentImports: recentImports.map((j) => ({
      id: j.id,
      type: j.type,
      fileName: j.fileName,
      status: j.status,
      totalRows: j.totalRows,
      successRows: j.successRows,
      errorRows: j.errorRows,
      createdAt: j.createdAt.toISOString(),
    })),
    storage: { usedBytes: used._sum.sizeBytes ?? 0, quotaBytes: settings.storageQuotaBytes },
    subscription: subscription
      ? {
          plan: subscription.plan,
          status: subscription.status,
          currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
          studentLimit: subscription.studentLimit,
        }
      : null,
  }
}

// ---------------------------------------------------------------------------
// Structure — every entity with its dependent counts, for the delete
// safeguards. Counts come from Prisma `_count` on the relations, so
// the page and the delete actions agree on the numbers (the actions
// still re-check server-side — the client is never trusted). The
// counts are LIVE-only: relations whose rows soft-delete
// (attendance sessions, assignments, notes, users, files) are counted
// with `deletedAt: null`, because a soft-deleted row is gone
// everywhere else in the app and must not permanently block a delete.
// The delete actions in `src/lib/actions/admin.ts` use the identical
// filtered counts — keep the two in agreement.
// ---------------------------------------------------------------------------

export type DepartmentRow = {
  id: string
  name: string
  code: string
  counts: { programmes: number; subjects: number; users: number }
}

export type ProgrammeRow = {
  id: string
  name: string
  code: string
  departmentId: string
  departmentName: string
  durationYears: number | null
  counts: { batches: number }
}

export type BatchRow = {
  id: string
  name: string
  startYear: number
  endYear: number | null
  programmeId: string
  programmeName: string
  counts: { sections: number; enrolments: number }
}

export type SectionRow = {
  id: string
  name: string
  batchId: string
  batchName: string
  /** Department code via batch → programme, so two sections with the
   * same name in different departments stay distinguishable in
   * pickers ("Section A · 2021-2025 · COMP" vs "… · IT"). */
  departmentCode: string
  counts: {
    enrolments: number
    facultyAssignments: number
    attendanceSessions: number
    assignments: number
    timetableSlots: number
    /** Live note/assignment files carrying this section id. A
     * SECTION note lists under the note (which has no section id of
     * its own), so the file count is what blocks the delete — without
     * it the note would survive while its file 403s for students. */
    files: number
  }
}

export type TermRow = {
  id: string
  name: string
  type: string
  startDate: string
  endDate: string
  isActive: boolean
  counts: {
    subjects: number
    enrolments: number
    facultyAssignments: number
    attendanceSessions: number
    assignments: number
    timetableSlots: number
  }
}

export type SubjectRow = {
  id: string
  code: string
  name: string
  color: string | null
  credits: number | null
  departmentId: string
  departmentName: string
  termId: string
  termName: string
  counts: {
    enrolments: number
    facultyAssignments: number
    attendanceSessions: number
    assignments: number
    notes: number
    timetableSlots: number
  }
}

export type StructureAssignmentRow = {
  id: string
  facultyId: string
  facultyName: string
  facultyEmail: string
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
  termId: string
  termName: string
}

export type StructureData = {
  departments: DepartmentRow[]
  programmes: ProgrammeRow[]
  batches: BatchRow[]
  sections: SectionRow[]
  terms: TermRow[]
  subjects: SubjectRow[]
  assignments: StructureAssignmentRow[]
  /** Faculty who may be assigned: active, not deleted, holding the
   * FACULTY role at this college. */
  facultyOptions: { id: string; name: string; email: string }[]
  /** All subjects, unfiltered — the assignment form's subject picker
   * must offer every subject even when the list above is filtered
   * by the search box. */
  subjectOptions: { id: string; code: string; name: string; termId: string }[]
}

export async function getStructureData(scope: AdminScope, q?: string): Promise<StructureData> {
  const collegeId = scope.collegeId
  // An HoD with no department assigned has no department scope — they
  // see empty lists, not the whole college. (The page also tells them
  // no department is assigned.)
  if (scope.isHod && !scope.department) {
    return {
      departments: [],
      programmes: [],
      batches: [],
      sections: [],
      terms: [],
      subjects: [],
      assignments: [],
      facultyOptions: [],
      subjectOptions: [],
    }
  }
  const departmentId = scope.department?.id ?? null
  // HoD sees only their department's tree. Terms are college-wide
  // (they have no department), so HoD sees all terms read-only.
  const deptFilter = departmentId ? { departmentId } : {}

  const query = typeof q === 'string' && q.trim() ? q.trim() : undefined

  const [
    departments,
    programmes,
    batches,
    sections,
    terms,
    subjects,
    assignments,
    facultyOptions,
    subjectOptions,
  ] = await Promise.all([
    prisma.department.findMany({
      where: { collegeId, ...(departmentId ? { id: departmentId } : {}) },
      select: {
        id: true,
        name: true,
        code: true,
        _count: {
          select: {
            programmes: true,
            subjects: true,
            // Soft-deleted users are gone — they must not block a delete.
            members: { where: { deletedAt: null } },
          },
        },
      },
      orderBy: { code: 'asc' },
    }),
    prisma.programme.findMany({
      where: { collegeId, ...deptFilter },
      select: {
        id: true,
        name: true,
        code: true,
        departmentId: true,
        durationYears: true,
        department: { select: { name: true } },
        _count: { select: { batches: true } },
      },
      orderBy: { code: 'asc' },
    }),
    prisma.batch.findMany({
      where: { collegeId, programme: departmentId ? { departmentId } : {} },
      select: {
        id: true,
        name: true,
        startYear: true,
        endYear: true,
        programmeId: true,
        programme: { select: { name: true } },
        _count: { select: { sections: true, enrolments: true } },
      },
      orderBy: [{ startYear: 'desc' }, { name: 'asc' }],
    }),
    prisma.section.findMany({
      where: {
        collegeId,
        batch: { programme: departmentId ? { departmentId } : {} },
      },
      select: {
        id: true,
        name: true,
        batchId: true,
        batch: {
          select: {
            name: true,
            programme: { select: { department: { select: { code: true } } } },
          },
        },
        _count: {
          select: {
            enrolments: true,
            facultyAssignments: true,
            // Live sessions/assignments/files only — soft-deleted rows
            // are gone and must not permanently block a delete.
            attendanceSessions: { where: { deletedAt: null } },
            assignments: { where: { deletedAt: null } },
            timetableSlots: true,
            files: { where: { deletedAt: null } },
          },
        },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.term.findMany({
      where: { collegeId },
      select: {
        id: true,
        name: true,
        type: true,
        startDate: true,
        endDate: true,
        isActive: true,
        _count: {
          select: {
            subjects: true,
            enrolments: true,
            facultyAssignments: true,
            attendanceSessions: { where: { deletedAt: null } },
            assignments: { where: { deletedAt: null } },
            timetableSlots: true,
          },
        },
      },
      orderBy: [{ startDate: 'desc' }, { name: 'asc' }],
    }),
    prisma.subject.findMany({
      where: {
        collegeId,
        ...deptFilter,
        ...(query
          ? {
              OR: [
                { code: { contains: query, mode: 'insensitive' } },
                { name: { contains: query, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        code: true,
        name: true,
        color: true,
        credits: true,
        departmentId: true,
        department: { select: { name: true } },
        termId: true,
        term: { select: { name: true } },
        _count: {
          select: {
            enrolments: true,
            facultyAssignments: true,
            attendanceSessions: { where: { deletedAt: null } },
            assignments: { where: { deletedAt: null } },
            notes: { where: { deletedAt: null } },
            timetableSlots: true,
          },
        },
      },
      orderBy: [{ term: { startDate: 'desc' } }, { code: 'asc' }],
    }),
    prisma.facultyAssignment.findMany({
      where: {
        collegeId,
        subject: departmentId ? { departmentId } : {},
        ...(query
          ? {
              OR: [
                { faculty: { name: { contains: query, mode: 'insensitive' } } },
                { subject: { code: { contains: query, mode: 'insensitive' } } },
                { subject: { name: { contains: query, mode: 'insensitive' } } },
                { section: { name: { contains: query, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        facultyId: true,
        faculty: { select: { name: true, email: true } },
        subjectId: true,
        subject: { select: { code: true, name: true } },
        sectionId: true,
        section: { select: { name: true } },
        termId: true,
        term: { select: { name: true } },
      },
      orderBy: [{ subject: { code: 'asc' } }, { section: { name: 'asc' } }],
    }),
    prisma.user.findMany({
      where: {
        collegeId,
        deletedAt: null,
        isActive: true,
        roles: { some: { role: 'FACULTY', collegeId } },
      },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    }),
    prisma.subject.findMany({
      where: { collegeId, ...deptFilter },
      select: { id: true, code: true, name: true, termId: true },
      orderBy: [{ term: { startDate: 'desc' } }, { code: 'asc' }],
    }),
  ])

  return {
    departments: departments.map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      counts: {
        programmes: d._count.programmes,
        subjects: d._count.subjects,
        users: d._count.members,
      },
    })),
    programmes: programmes.map((p) => ({
      id: p.id,
      name: p.name,
      code: p.code,
      departmentId: p.departmentId,
      departmentName: p.department.name,
      durationYears: p.durationYears,
      counts: { batches: p._count.batches },
    })),
    batches: batches.map((b) => ({
      id: b.id,
      name: b.name,
      startYear: b.startYear,
      endYear: b.endYear,
      programmeId: b.programmeId,
      programmeName: b.programme.name,
      counts: { sections: b._count.sections, enrolments: b._count.enrolments },
    })),
    sections: sections.map((s) => ({
      id: s.id,
      name: s.name,
      batchId: s.batchId,
      batchName: s.batch.name,
      departmentCode: s.batch.programme.department.code,
      counts: {
        enrolments: s._count.enrolments,
        facultyAssignments: s._count.facultyAssignments,
        attendanceSessions: s._count.attendanceSessions,
        assignments: s._count.assignments,
        timetableSlots: s._count.timetableSlots,
        files: s._count.files,
      },
    })),
    terms: terms.map((t) => ({
      id: t.id,
      name: t.name,
      type: t.type,
      startDate: t.startDate.toISOString(),
      endDate: t.endDate.toISOString(),
      isActive: t.isActive,
      counts: {
        subjects: t._count.subjects,
        enrolments: t._count.enrolments,
        facultyAssignments: t._count.facultyAssignments,
        attendanceSessions: t._count.attendanceSessions,
        assignments: t._count.assignments,
        timetableSlots: t._count.timetableSlots,
      },
    })),
    subjects: subjects.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      color: s.color,
      credits: s.credits,
      departmentId: s.departmentId,
      departmentName: s.department.name,
      termId: s.termId,
      termName: s.term.name,
      counts: {
        enrolments: s._count.enrolments,
        facultyAssignments: s._count.facultyAssignments,
        attendanceSessions: s._count.attendanceSessions,
        assignments: s._count.assignments,
        notes: s._count.notes,
        timetableSlots: s._count.timetableSlots,
      },
    })),
    assignments: assignments.map((a) => ({
      id: a.id,
      facultyId: a.facultyId,
      facultyName: a.faculty.name,
      facultyEmail: a.faculty.email,
      subjectId: a.subjectId,
      subjectCode: a.subject.code,
      subjectName: a.subject.name,
      sectionId: a.sectionId,
      sectionName: a.section.name,
      termId: a.termId,
      termName: a.term.name,
    })),
    // HoD is read-only and has no assignment form — do not ship the
    // whole college's faculty names/emails in the RSC payload.
    facultyOptions: scope.isHod ? [] : facultyOptions,
    subjectOptions,
  }
}

// ---------------------------------------------------------------------------
// User management — admin list, HoD read-only list, promotion form (A2).
// ---------------------------------------------------------------------------

export type AdminUserRoleFilter = 'STUDENT' | 'FACULTY' | 'HOD' | 'COLLEGE_ADMIN'
export type AdminUserStatusFilter = 'active' | 'deactivated' | 'pending'

export type AdminUserListItem = {
  id: string
  name: string
  email: string
  rollNumber: string | null
  departmentName: string | null
  roles: Role[]
  isActive: boolean
  mustSetPassword: boolean
  createdAt: string
}

export type AdminUsersData = {
  users: AdminUserListItem[]
  total: number
  totalPages: number
  page: number
  q: string
  role: AdminUserRoleFilter | undefined
  status: AdminUserStatusFilter | undefined
  counts: { active: number; deactivated: number; pending: number }
  /** True when the caller is a HoD viewing read-only (no actions). */
  readOnly: boolean
}

const PAGE_SIZE = 20

const ROLE_FILTERS: readonly AdminUserRoleFilter[] = ['STUDENT', 'FACULTY', 'HOD', 'COLLEGE_ADMIN']
const STATUS_FILTERS: readonly AdminUserStatusFilter[] = ['active', 'deactivated', 'pending']

function statusWhere(status: AdminUserStatusFilter): {
  isActive?: boolean
  mustSetPassword?: boolean
} {
  if (status === 'deactivated') return { isActive: false }
  // Pending means invited but not yet activated — an account that was
  // deactivated before activating counts as deactivated, not pending,
  // so the three buckets stay disjoint.
  if (status === 'pending') return { isActive: true, mustSetPassword: true }
  return { isActive: true, mustSetPassword: false }
}

/** The user-list query, shared by the admin list and the HoD
 * read-only list — only the extra scope filter differs. */
async function loadUsers({
  collegeId,
  departmentId,
  q,
  role,
  status,
  page,
  readOnly,
}: {
  collegeId: string
  departmentId?: string
  q: string
  role: AdminUserRoleFilter | undefined
  status: AdminUserStatusFilter | undefined
  page: number
  readOnly: boolean
}): Promise<AdminUsersData> {
  const search = q.trim()
  const where = {
    collegeId,
    ...(departmentId ? { departmentId } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
            { rollNumber: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
    ...(role ? { roles: { some: { role } } } : {}),
    ...(status ? statusWhere(status) : {}),
  }
  // The status counts match the list's scope: a HoD sees their
  // department's counts, not the whole college's.
  const scopeFilter = departmentId ? { departmentId } : {}
  const [total, active, deactivated, pending] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.count({
      where: { collegeId, ...scopeFilter, isActive: true, mustSetPassword: false },
    }),
    prisma.user.count({ where: { collegeId, ...scopeFilter, isActive: false } }),
    prisma.user.count({
      where: { collegeId, ...scopeFilter, isActive: true, mustSetPassword: true },
    }),
  ])
  // Clamp the page BEFORE skipping: ?page=999 renders the last page,
  // not an empty list that claims to be it (same paginate helper the
  // student pages use).
  const { totalPages, safePage, skip, take } = paginate(total, page, PAGE_SIZE)
  const rows = await prisma.user.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    select: {
      id: true,
      name: true,
      email: true,
      rollNumber: true,
      department: { select: { name: true } },
      roles: { select: { role: true } },
      isActive: true,
      mustSetPassword: true,
      createdAt: true,
    },
    skip,
    take,
  })
  return {
    users: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      rollNumber: u.rollNumber,
      departmentName: u.department?.name ?? null,
      roles: u.roles.map((r) => r.role),
      isActive: u.isActive,
      mustSetPassword: u.mustSetPassword,
      createdAt: u.createdAt.toISOString(),
    })),
    total,
    totalPages,
    page: safePage,
    q: search,
    role,
    status,
    counts: { active, deactivated, pending },
    readOnly,
  }
}

/** College-admin user list: every user of the college. */
export async function getAdminUsersData(
  collegeId: string,
  searchParams: Record<string, string | string[] | undefined>,
): Promise<AdminUsersData> {
  return loadUsers({
    collegeId,
    q: typeof searchParams.q === 'string' ? searchParams.q : '',
    role: parseEnumParam(searchParams.role, ROLE_FILTERS, undefined),
    status: parseEnumParam(searchParams.status, STATUS_FILTERS, undefined),
    page: parsePageParam(searchParams.page),
    readOnly: false,
  })
}

/** HoD read-only list: users of the HoD's department only. Returns
 * null when the caller has no department (nothing to show). The
 * department comes from getAdminScope (A1) instead of a second
 * user-row lookup — getAdminScope already resolves it, and returns
 * null for callers with no college or no admin/HoD role, which is
 * stricter than the old lookup (a non-staff user with a department
 * row would previously have got a list). */
export async function getHoDUsersData(
  ctx: AuthContext,
  searchParams: Record<string, string | string[] | undefined>,
): Promise<AdminUsersData | null> {
  const scope = await getAdminScope(ctx)
  if (!scope?.department) return null
  return loadUsers({
    collegeId: scope.collegeId,
    departmentId: scope.department.id,
    q: typeof searchParams.q === 'string' ? searchParams.q : '',
    role: parseEnumParam(searchParams.role, ROLE_FILTERS, undefined),
    status: parseEnumParam(searchParams.status, STATUS_FILTERS, undefined),
    page: parsePageParam(searchParams.page),
    readOnly: true,
  })
}

export type PromotionFormData = {
  terms: { id: string; name: string; isActive: boolean }[]
  // Sections and batches carry a display label with the department
  // code ("A · 2021-2025 · COMP") — bare names collide as soon as a
  // second department exists (two sections "A", two batches
  // "2021-2025"), and the admin must be able to tell them apart.
  sections: { id: string; name: string; label: string }[]
  batches: { id: string; name: string; label: string }[]
}

/** Terms, sections and batches for the promotion form — all
 * college-scoped. Sections and batches are college-level (not
 * per-term), so the same ids are valid in the target term. */
export async function getPromotionFormData(collegeId: string): Promise<PromotionFormData> {
  const [terms, sections, batches] = await Promise.all([
    prisma.term.findMany({
      where: { collegeId },
      orderBy: [{ startDate: 'desc' }],
      select: { id: true, name: true, isActive: true },
    }),
    prisma.section.findMany({
      where: { collegeId },
      orderBy: [{ name: 'asc' }],
      select: {
        id: true,
        name: true,
        batch: {
          select: {
            name: true,
            programme: { select: { department: { select: { code: true } } } },
          },
        },
      },
    }),
    prisma.batch.findMany({
      where: { collegeId },
      orderBy: [{ name: 'asc' }],
      select: {
        id: true,
        name: true,
        programme: { select: { department: { select: { code: true } } } },
      },
    }),
  ])
  return {
    terms,
    sections: sections.map((s) => ({
      id: s.id,
      name: s.name,
      label: `${s.name} · ${s.batch.name} · ${s.batch.programme.department.code}`,
    })),
    batches: batches.map((b) => ({
      id: b.id,
      name: b.name,
      label: `${b.name} · ${b.programme.department.code}`,
    })),
  }
}
