import 'server-only'

import type { ComplaintCategory, ComplaintPriority, ComplaintStatus, Prisma } from '@prisma/client'

import { prisma } from './prisma'
import { impersonationMarker, type AuthContext } from './auth-server'
import { writeAudit } from './auth-lockout'
import { complaintSlaDueAt, getCollegeSettings, type CollegeSettings } from './college-settings'
import type { FacultyComplaintScope } from './faculty-data'
import { notifyCollegeAdmins, notifyCollegeHods } from './notifications'
import { paginate } from './student-data'
import type { ComplaintHistoryItem, ComplaintReplyItem } from './student-data'
import { bestEffort } from './action-result'

// The S1 impersonation marker, threaded from the page's session
// through the queue loaders so backfill and escalation audit rows
// written during an impersonation session carry it (S1 rebase).
// Undefined when nobody is impersonating — writeAudit then writes
// the entry unchanged.
type AuditImpersonation = { impersonatedBy: string; impersonationId: string } | undefined

// Staff complaint data-access layer (Phase 2, A4). Mirrors the Phase 1
// getStudentScope / getComplaintsData pattern: ONE place where staff
// complaint pages read data — every query is scoped by college_id,
// and for faculty by assignment (their own) or department (HoD).
// The student thread never includes internal notes (the Phase 1
// student reply query already filters isInternal = false — verified);
// the staff detail below includes them, flagged, so staff can tell
// them apart.
//
// SLA: slaDueAt is createdAt + the category's SLA hours from
// College.settings (see complaintSlaDueAt in college-settings.ts).
// Phase 1 left it null; staff opening a complaint backfills it (see
// backfillSlaDueAt below). Until it is stored, every display and
// overdue check computes the same value from createdAt + settings,
// so a complaint is never "undue" just because it predates A4.

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type StaffComplaintDetail = {
  id: string
  number: string
  subject: string
  description: string
  category: ComplaintCategory
  status: ComplaintStatus
  priority: ComplaintPriority
  raisedAt: string
  raisedBy: string
  assignee: string | null
  assigneeId: string | null
  /** Stored slaDueAt, or the computed one when it has not been
   * backfilled yet — the queue always shows a due date. */
  slaDueAt: string | null
  /** "Due in 5h" / "Overdue by 2d", from the due date above. */
  slaText: string
  isOverdue: boolean
  /** An escalation history row exists for this complaint. */
  escalated: boolean
  replyCount: number
  /** "2d" from filing to the first RESOLVED history row, or null
   * when it has never been resolved. Largest whole unit, like the
   * SLA countdown. */
  resolvedIn: string | null
  history: ComplaintHistoryItem[]
  replies: ComplaintReplyItem[]
}

export type ComplaintQueueFilters = {
  q?: string
  status?: ComplaintStatus
  category?: ComplaintCategory
  priority?: ComplaintPriority
  overdue?: boolean
  /** A staff user id, or 'unassigned' for complaints with no assignee. */
  assigneeId?: string
  page: number
}

export type StaffComplaintsData = {
  items: StaffComplaintDetail[]
  total: number
  totalPages: number
  page: number
  counts: { open: number; inProgress: number; overdue: number; resolved: number }
  /** FACULTY/HOD users of the college, for the assign control and the
   * assignee filter. */
  staff: { id: string; name: string; role: string }[]
}

const PAGE_SIZE = 10

// ---------------------------------------------------------------------------
// SLA display helpers
// ---------------------------------------------------------------------------

/** Largest whole unit, floored: 45m, 5h, 2d. */
function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 60) return `${Math.max(minutes, 0)}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

function dueDateOf(
  row: { createdAt: Date; category: ComplaintCategory; slaDueAt: Date | null },
  settings: CollegeSettings,
): Date {
  return row.slaDueAt ?? complaintSlaDueAt(row.createdAt, row.category, settings)
}

function isOverdueRow(
  row: { createdAt: Date; category: ComplaintCategory; slaDueAt: Date | null; status: string },
  settings: CollegeSettings,
  now: Date,
): boolean {
  if (row.status !== 'OPEN' && row.status !== 'IN_PROGRESS') return false
  return dueDateOf(row, settings) < now
}

function slaTextFor(
  row: { createdAt: Date; category: ComplaintCategory; slaDueAt: Date | null },
  settings: CollegeSettings,
  now: Date,
): string {
  const due = dueDateOf(row, settings)
  if (due < now) return `Overdue by ${formatDuration(now.getTime() - due.getTime())}`
  return `Due in ${formatDuration(due.getTime() - now.getTime())}`
}

/** Prisma fragment for "overdue right now": status OPEN/IN_PROGRESS and
 * the due date passed. Complaints without a stored slaDueAt are
 * overdue when createdAt + their category's SLA hours has passed —
 * the per-category cutoff is expressible in the query, so the filter
 * does not need a backfill first. */
function overdueWhere(settings: CollegeSettings, now: Date): Prisma.ComplaintWhereInput {
  return {
    status: { in: ['OPEN', 'IN_PROGRESS'] },
    OR: [
      { slaDueAt: { lt: now } },
      {
        slaDueAt: null,
        OR: (Object.keys(settings.complaintSlaHours) as ComplaintCategory[]).map((category) => ({
          category,
          createdAt: {
            lt: new Date(now.getTime() - settings.complaintSlaHours[category] * 3600000),
          },
        })),
      },
    ],
  }
}

// ---------------------------------------------------------------------------
// Queue loader (shared by the admin and faculty queues)
// ---------------------------------------------------------------------------

type ComplaintRow = Prisma.ComplaintGetPayload<{
  select: {
    id: true
    complaintNumber: true
    subject: true
    description: true
    category: true
    status: true
    priority: true
    createdAt: true
    slaDueAt: true
    raisedBy: { select: { name: true } }
    assignedTo: { select: { id: true; name: true } }
    history: {
      select: {
        action: true
        fromStatus: true
        toStatus: true
        note: true
        createdAt: true
        actor: { select: { name: true } }
      }
    }
    replies: {
      select: {
        id: true
        body: true
        createdAt: true
        isInternal: true
        authorId: true
        author: { select: { name: true } }
      }
    }
  }
}>

const complaintSelect = {
  id: true,
  complaintNumber: true,
  subject: true,
  description: true,
  category: true,
  status: true,
  priority: true,
  createdAt: true,
  slaDueAt: true,
  raisedBy: { select: { name: true } },
  assignedTo: { select: { id: true, name: true } },
  history: {
    select: {
      action: true,
      fromStatus: true,
      toStatus: true,
      note: true,
      createdAt: true,
      actor: { select: { name: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
  replies: {
    where: { deletedAt: null },
    select: {
      id: true,
      body: true,
      createdAt: true,
      isInternal: true,
      authorId: true,
      author: { select: { name: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.ComplaintSelect

function toDetail(
  row: ComplaintRow,
  settings: CollegeSettings,
  now: Date,
  viewerId: string,
): StaffComplaintDetail {
  const resolvedAt = row.history.find((h) => h.action === 'RESOLVED')?.createdAt
  return {
    id: row.id,
    number: row.complaintNumber,
    subject: row.subject,
    description: row.description,
    category: row.category,
    status: row.status,
    priority: row.priority,
    raisedAt: row.createdAt.toISOString(),
    raisedBy: row.raisedBy.name,
    assignee: row.assignedTo?.name ?? null,
    assigneeId: row.assignedTo?.id ?? null,
    slaDueAt: dueDateOf(row, settings).toISOString(),
    slaText: slaTextFor(row, settings, now),
    isOverdue: isOverdueRow(row, settings, now),
    escalated: row.history.some((h) => h.note?.startsWith('Escalated:')),
    replyCount: row.replies.length,
    resolvedIn: resolvedAt ? formatDuration(resolvedAt.getTime() - row.createdAt.getTime()) : null,
    history: row.history.map((h) => ({
      action: h.action,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actor: h.actor?.name ?? 'System',
      note: h.note,
      at: h.createdAt.toISOString(),
    })),
    replies: row.replies.map((r) => ({
      id: r.id,
      author: r.author?.name ?? 'Unknown',
      body: r.body,
      at: r.createdAt.toISOString(),
      isOwn: r.authorId === viewerId,
      isInternal: r.isInternal,
    })),
  }
}

/** The COMPLAINT_SLA_BACKFILLED AuditLog row, shared by the queue
 * backfill below and the escalation path: a computed slaDueAt stored
 * for a pre-A4 row always gets the audit row, whichever path stored
 * it (A4 fix round). */
async function writeSlaBackfillAudit(
  collegeId: string,
  actorId: string | null,
  row: { id: string; complaintNumber: string; category: ComplaintCategory },
  settings: CollegeSettings,
  due: Date,
  impersonation?: AuditImpersonation,
): Promise<void> {
  await writeAudit({
    collegeId,
    actorId,
    impersonation,
    action: 'COMPLAINT_SLA_BACKFILLED',
    entityType: 'Complaint',
    entityId: row.id,
    newValue: {
      complaintNumber: row.complaintNumber,
      category: row.category,
      slaHours: settings.complaintSlaHours[row.category],
      slaDueAt: due.toISOString(),
    },
  })
}

/** Backfill slaDueAt for the page's complaints that still lack it
 * (Phase 1 rows, filed before A4). The audit entry notes the backfill,
 * per the spec. Runs best-effort: a failed backfill never breaks the
 * queue — the display already falls back to the computed due date.
 * The update is guarded on slaDueAt still being null, so two
 * concurrent queue loads cannot both store it and both write the
 * audit row — only the load whose update actually landed audits. */
async function backfillSlaDueAt(
  collegeId: string,
  actorId: string,
  rows: ComplaintRow[],
  settings: CollegeSettings,
  impersonation?: AuditImpersonation,
): Promise<void> {
  await Promise.all(
    rows
      .filter((r) => r.slaDueAt === null)
      .map((row) =>
        bestEffort('Complaint SLA backfill', async () => {
          const due = complaintSlaDueAt(row.createdAt, row.category, settings)
          const updated = await prisma.complaint.updateMany({
            where: { id: row.id, slaDueAt: null },
            data: { slaDueAt: due },
          })
          if (updated.count === 0) return // Another load backfilled it first.
          await writeSlaBackfillAudit(collegeId, actorId, row, settings, due, impersonation)
        }),
      ),
  )
}

async function loadComplaintQueue(
  collegeId: string,
  actorId: string,
  baseWhere: Prisma.ComplaintWhereInput,
  filters: ComplaintQueueFilters,
  impersonation?: AuditImpersonation,
): Promise<StaffComplaintsData> {
  const settings = await getCollegeSettings(collegeId)
  const now = new Date()
  // The overdue fragment and the search fragment both carry their own
  // OR, and the HoD baseWhere carries one too — they must live under
  // AND, never spread at the top level, or one OR would silently
  // overwrite another (an HoD searching would lose their department
  // scoping and see the whole college).
  const searchClause: Prisma.ComplaintWhereInput | null = filters.q
    ? {
        OR: [
          { subject: { contains: filters.q, mode: 'insensitive' } },
          { description: { contains: filters.q, mode: 'insensitive' } },
          { complaintNumber: { contains: filters.q, mode: 'insensitive' } },
        ],
      }
    : null
  const andClauses: Prisma.ComplaintWhereInput[] = [
    ...(filters.overdue ? [overdueWhere(settings, now)] : []),
    ...(searchClause ? [searchClause] : []),
  ]
  const where: Prisma.ComplaintWhereInput = {
    ...baseWhere,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.priority ? { priority: filters.priority } : {}),
    ...(filters.assigneeId === 'unassigned'
      ? { assignedToId: null }
      : filters.assigneeId
        ? { assignedToId: filters.assigneeId }
        : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  }

  const [total, counts, staff] = await Promise.all([
    prisma.complaint.count({ where }),
    Promise.all([
      prisma.complaint.count({ where: { ...baseWhere, status: 'OPEN' } }),
      prisma.complaint.count({ where: { ...baseWhere, status: 'IN_PROGRESS' } }),
      prisma.complaint.count({ where: { ...baseWhere, AND: [overdueWhere(settings, now)] } }),
      prisma.complaint.count({ where: { ...baseWhere, status: 'RESOLVED' } }),
    ]),
    prisma.user.findMany({
      where: {
        collegeId,
        isActive: true,
        roles: { some: { role: { in: ['FACULTY', 'HOD'] } } },
      },
      select: { id: true, name: true, roles: { select: { role: true } } },
      orderBy: { name: 'asc' },
    }),
  ])

  const { totalPages, safePage, skip, take } = paginate(total, filters.page, PAGE_SIZE)
  const pageRows = await prisma.complaint.findMany({
    where,
    select: complaintSelect,
    orderBy: { createdAt: 'desc' },
    skip,
    take,
  })

  await backfillSlaDueAt(collegeId, actorId, pageRows, settings, impersonation)

  return {
    items: pageRows.map((r) => toDetail(r, settings, now, actorId)),
    total,
    totalPages,
    page: safePage,
    counts: {
      open: counts[0],
      inProgress: counts[1],
      overdue: counts[2],
      resolved: counts[3],
    },
    staff: staff.map((s) => ({
      id: s.id,
      name: s.name,
      role: s.roles.some((r) => r.role === 'HOD') ? 'HOD' : 'FACULTY',
    })),
  }
}

// ---------------------------------------------------------------------------
// Admin queue — the whole college.
// ---------------------------------------------------------------------------

export async function getAdminComplaints(
  collegeId: string,
  actorId: string,
  filters: ComplaintQueueFilters,
  impersonation?: AuditImpersonation,
): Promise<StaffComplaintsData> {
  return loadComplaintQueue(
    collegeId,
    actorId,
    { collegeId, deletedAt: null },
    filters,
    impersonation,
  )
}

// ---------------------------------------------------------------------------
// Faculty queue — assigned to the caller, or (HoD) their department's.
// A complaint belongs to a department through its raiser: the student
// who filed it. A plain faculty member sees only what is assigned to
// them; they never see the full queue.
// ---------------------------------------------------------------------------

export async function getFacultyComplaints(
  ctx: AuthContext,
  scope: FacultyComplaintScope,
  filters: ComplaintQueueFilters,
): Promise<StaffComplaintsData> {
  const baseWhere: Prisma.ComplaintWhereInput =
    scope.isHod && scope.department
      ? {
          collegeId: scope.collegeId,
          deletedAt: null,
          OR: [{ assignedToId: ctx.user.id }, { raisedBy: { departmentId: scope.department.id } }],
        }
      : { collegeId: scope.collegeId, deletedAt: null, assignedToId: ctx.user.id }
  return loadComplaintQueue(
    scope.collegeId,
    ctx.user.id,
    baseWhere,
    filters,
    impersonationMarker(ctx),
  )
}

// ---------------------------------------------------------------------------
// One complaint for a staff action — scope-checked.
// Returns the complaint plus what the caller may do with it:
// - canView: admin (own college), assignee, or HoD of the raiser's
//   department.
// - canAct: admin, HoD of the raiser's department, or the assignee —
//   the staff who may change status, priority, or reply.
// - canAssign: admin, or HoD of the raiser's department.
// A plain faculty member who is not the assignee gets nothing back.
// ---------------------------------------------------------------------------

export type StaffComplaintAccess = {
  id: string
  collegeId: string
  complaintNumber: string
  subject: string
  category: ComplaintCategory
  status: ComplaintStatus
  priority: ComplaintPriority
  slaDueAt: Date | null
  createdAt: Date
  raisedById: string
  raisedByName: string
  raisedByDepartmentId: string | null
  assignedToId: string | null
  assignedToName: string | null
  canView: boolean
  canAct: boolean
  canAssign: boolean
}

export async function loadComplaintForStaff(
  ctx: AuthContext,
  complaintId: string,
): Promise<StaffComplaintAccess | null> {
  if (!ctx.collegeId) return null
  const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
  const isHod = ctx.roles.includes('HOD')
  const isFaculty = ctx.roles.includes('FACULTY')
  if (!isAdmin && !isHod && !isFaculty) return null

  const complaint = await prisma.complaint.findFirst({
    where: { id: complaintId, collegeId: ctx.collegeId, deletedAt: null },
    select: {
      id: true,
      collegeId: true,
      complaintNumber: true,
      subject: true,
      category: true,
      status: true,
      priority: true,
      slaDueAt: true,
      createdAt: true,
      raisedById: true,
      raisedBy: { select: { name: true, departmentId: true } },
      assignedToId: true,
      assignedTo: { select: { name: true } },
    },
  })
  if (!complaint) return null

  // The HoD's department comes from their own user row, not from a
  // faculty scope: complaint work has no term, and an HoD who does
  // not teach has no FacultyAssignment rows at all.
  let hodDepartmentId: string | null = null
  if (isHod) {
    const me = await prisma.user.findUnique({
      where: { id: ctx.user.id },
      select: { departmentId: true },
    })
    hodDepartmentId = me?.departmentId ?? null
  }
  const inHodDepartment =
    isHod && hodDepartmentId !== null && complaint.raisedBy.departmentId === hodDepartmentId
  const isAssignee = complaint.assignedToId === ctx.user.id

  const canView = isAdmin || inHodDepartment || isAssignee
  const canAct = isAdmin || inHodDepartment || isAssignee
  const canAssign = isAdmin || inHodDepartment
  if (!canView) return null
  return {
    id: complaint.id,
    collegeId: complaint.collegeId,
    complaintNumber: complaint.complaintNumber,
    subject: complaint.subject,
    category: complaint.category,
    status: complaint.status,
    priority: complaint.priority,
    slaDueAt: complaint.slaDueAt,
    createdAt: complaint.createdAt,
    raisedById: complaint.raisedById,
    raisedByName: complaint.raisedBy.name,
    raisedByDepartmentId: complaint.raisedBy.departmentId,
    assignedToId: complaint.assignedToId,
    assignedToName: complaint.assignedTo?.name ?? null,
    canView,
    canAct,
    canAssign,
  }
}

// ---------------------------------------------------------------------------
// Escalation — evaluated when a staff queue is loaded and when a
// complaint is opened (no cron in Phase 2). An overdue OPEN /
// IN_PROGRESS complaint is flagged, its priority raised to HIGH on
// first detection, and college admins + the raiser's department HoD
// notified once. "Once" is enforced by the escalation history row:
// a complaint that already has one is skipped. The check is repeated
// inside the transaction so two queue loads at the same instant do
// not both fire it (the window is still racy under read-committed
// isolation — same class of race as the complaint-number retry —
// but the duplicate is a second notification, never a wrong state).
// ---------------------------------------------------------------------------

const ESCALATION_NOTE_PREFIX = 'Escalated:'

export async function evaluateComplaintEscalations(
  collegeId: string,
  impersonation?: AuditImpersonation,
): Promise<void> {
  const settings = await getCollegeSettings(collegeId)
  const now = new Date()
  const rows = await prisma.complaint.findMany({
    where: { collegeId, deletedAt: null, status: { in: ['OPEN', 'IN_PROGRESS'] } },
    select: {
      id: true,
      complaintNumber: true,
      subject: true,
      category: true,
      priority: true,
      createdAt: true,
      slaDueAt: true,
      raisedBy: { select: { departmentId: true } },
      history: {
        where: { note: { startsWith: ESCALATION_NOTE_PREFIX } },
        select: { id: true },
      },
    },
  })

  for (const row of rows) {
    const due = row.slaDueAt ?? complaintSlaDueAt(row.createdAt, row.category, settings)
    if (due >= now) continue
    if (row.history.length > 0) continue
    const overdueBy = formatDuration(now.getTime() - due.getTime())
    const raise = row.priority !== 'HIGH'
    const note = raise
      ? `${ESCALATION_NOTE_PREFIX} overdue by ${overdueBy} — priority raised to HIGH`
      : `${ESCALATION_NOTE_PREFIX} overdue by ${overdueBy} — already HIGH, admins notified`

    // The transaction returns whether it fired and whether it stored
    // the slaDueAt: the stored value is re-read inside the transaction,
    // so a concurrent queue backfill that already stored it does not
    // get a duplicate COMPLAINT_SLA_BACKFILLED audit row from here.
    // The update is skipped entirely when there is nothing to change
    // (already HIGH with a stored slaDueAt) — Prisma rejects an empty
    // update, and the history row is the escalation record either way.
    const { fired, backfilled } = await prisma.$transaction(async (tx) => {
      const existing = await tx.complaintHistory.findFirst({
        where: { complaintId: row.id, note: { startsWith: ESCALATION_NOTE_PREFIX } },
        select: { id: true },
      })
      if (existing) return { fired: false, backfilled: false }
      const current = await tx.complaint.findUnique({
        where: { id: row.id },
        select: { slaDueAt: true },
      })
      const backfilled = current?.slaDueAt == null
      const data: Prisma.ComplaintUpdateInput = {}
      if (raise) data.priority = 'HIGH'
      if (backfilled) data.slaDueAt = due
      if (Object.keys(data).length > 0) {
        await tx.complaint.update({
          where: { id: row.id },
          data,
        })
      }
      await tx.complaintHistory.create({
        data: {
          collegeId,
          complaintId: row.id,
          actorId: null,
          action: 'STATUS_CHANGED',
          note,
        },
      })
      return { fired: true, backfilled }
    })
    if (!fired) continue

    // A computed slaDueAt stored by this path gets the same backfill
    // audit row as the queue backfill (A4 fix round, spec nit 2).
    if (backfilled) {
      await bestEffort('Complaint SLA backfill (escalation)', () =>
        writeSlaBackfillAudit(collegeId, null, row, settings, due, impersonation),
      )
    }

    await bestEffort('Complaint escalation audit', () =>
      writeAudit({
        collegeId,
        actorId: null,
        impersonation,
        action: 'COMPLAINT_ESCALATED',
        entityType: 'Complaint',
        entityId: row.id,
        newValue: {
          complaintNumber: row.complaintNumber,
          // Resulting priority is always HIGH; previousPriority shows
          // whether the escalation actually raised it (A4 fix round,
          // spec nit 1 — the old row always claimed HIGH even when
          // the complaint was already HIGH).
          previousPriority: row.priority,
          priority: 'HIGH',
          overdueBy,
          slaDueAt: due.toISOString(),
        },
      }),
    )
    await bestEffort('Complaint escalation notification', () =>
      notifyCollegeAdmins({
        collegeId,
        title: `Complaint ${row.complaintNumber} is overdue`,
        body: `${row.subject} — overdue by ${overdueBy}.`,
        type: 'COMPLAINT',
        relatedId: row.id,
        event: 'complaintUpdated',
      }),
    )
    await bestEffort('Complaint escalation HoD notification', () =>
      notifyCollegeHods({
        collegeId,
        departmentId: row.raisedBy.departmentId,
        title: `Complaint ${row.complaintNumber} is overdue`,
        body: `${row.subject} — overdue by ${overdueBy}.`,
        type: 'COMPLAINT',
        relatedId: row.id,
        event: 'complaintUpdated',
      }),
    )
  }
}
