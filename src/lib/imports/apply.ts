import 'server-only'

import { Prisma } from '@prisma/client'

import { writeAudit } from '@/lib/auth-lockout'
import { createInvitedUser, sendInviteEmail } from '@/lib/invite'
import { prisma } from '@/lib/prisma'

import type { ImportType } from '@prisma/client'
import type { RowError, ValidatedRow } from './csv'

// Reference checks + applying rows (Phase 1, T4). This module owns
// every database read/write the import does. Rules, kept in one place:
//
// - DUPLICATES ARE ROW ERRORS, never silent overwrites and never
//   silent skips. A row that duplicates an existing record (same email
//   for users, same code for subjects, same enrolment) is reported with
//   its row number, field and message, and nothing is written for it.
//   Duplicates *within the same file* are row errors too.
//   The duplicate check runs against ALL users of the college —
//   every role, including soft-deleted accounts — because the
//   database unique is @@unique([collegeId, email]) regardless of
//   role, and a soft-deleted account still blocks its email (and its
//   roll number, via the per-college roll-number unique index) at the
//   DB level. A preview that ignored them would call a row valid and
//   the commit would fail on the constraint instead.
// - Matching is CASE-INSENSITIVE for codes and names (department and
//   subject codes, term / section / batch names, emails, roll
//   numbers): `comp` or `semester 6` resolves instead of erroring.
//   Stored values keep their original case; only the comparison is
//   lowered.
// - Batch names must be unambiguous per college for import: a batch
//   name that exists in more than one programme is a row error even
//   when batchName was given, because the enrolment's batch cannot be
//   picked between them. (Batch is @@unique([collegeId, programmeId,
//   name]), so two programmes can each have a batch "2021-2025".)
// - Validation resolves every reference ONCE and carries the ids on
//   ResolvedRow — apply time re-queries nothing. The users needed for
//   duplicate detection and for enrolment resolution are fetched once
//   in loadLookups and shared, not re-queried per check.
// - Rows are applied ONE AT A TIME, each in its own transaction.
//   A whole-file transaction would roll back every good row because of
//   one bad one; per-row transactions let the valid rows land and the
//   bad ones be reported. A row that fails at write time (e.g. a race
//   duplicate) becomes a row error, never a crashed import.
// - Imported users are created exactly like an admin invite: no
//   password in the CSV, no auto-activation, no invented credentials.
//   The account is invite-pending (mustSetPassword) and the activation
//   email is sent with the same flow as /admin/invite. If the email
//   fails, the account still exists and the row carries a warning —
//   the admin can re-send the invite from the Invite page.

// The database ids a validated row's references resolved to, carried
// from validation to apply time so apply re-queries nothing.
export type ResolvedIds =
  | { kind: 'users'; departmentId: string }
  | { kind: 'subjects'; departmentId: string; termId: string }
  | {
      kind: 'enrolments'
      studentId: string
      subjectId: string
      sectionId: string
      batchId: string
      termId: string
    }

export type ResolvedRow<T extends ImportType> = {
  line: number
  row: ValidatedRow<T>
  resolved: ResolvedIds
  warning?: string
}

export type ValidateResult<T extends ImportType> = {
  valid: ResolvedRow<T>[]
  errors: RowError[]
}

type Ctx = {
  collegeId: string
  actorId: string
  // S1: the impersonation marker, threaded from the commit action so
  // the import's audit entry carries it when an impersonated admin
  // commits an import.
  impersonation?: { impersonatedBy: string; impersonationId: string }
}

// Reference lookups, cached per validation run so a 1000-row file
// does not issue 1000 identical queries. Code/name keys are stored
// lowercased (matching is case-insensitive); stored values keep
// their original case.
type CollegeUser = {
  id: string
  email: string
  rollNumber: string | null
  deletedAt: Date | null
  roles: string[]
}

type Lookups = {
  departments: Map<string, string>
  terms: Map<string, string>
  // Every user of the college, every role, including soft-deleted
  // accounts — the duplicate sets are derived from this one fetch.
  allUsers: CollegeUser[]
  // Live students only, for enrolment resolution.
  usersByEmail: Map<string, { id: string; roles: string[] }>
  subjectsByCode: Map<string, { id: string; departmentId: string }>
  sectionsByName: Map<string, { id: string; batchId: string }[]>
  // Every batch with this name (usually one — more than one means
  // the name is ambiguous across programmes, see validateReferences).
  batchesByName: Map<string, string[]>
}

async function loadLookups(collegeId: string, type: ImportType): Promise<Lookups> {
  const lookups: Lookups = {
    departments: new Map(),
    terms: new Map(),
    allUsers: [],
    usersByEmail: new Map(),
    subjectsByCode: new Map(),
    sectionsByName: new Map(),
    batchesByName: new Map(),
  }
  if (type === 'STUDENTS' || type === 'FACULTY' || type === 'SUBJECTS') {
    const departments = await prisma.department.findMany({
      where: { collegeId },
      select: { id: true, code: true },
    })
    for (const d of departments) lookups.departments.set(d.code.toLowerCase(), d.id)
  }
  if (type === 'SUBJECTS' || type === 'ENROLMENTS') {
    const terms = await prisma.term.findMany({
      where: { collegeId },
      select: { id: true, name: true },
    })
    for (const t of terms) lookups.terms.set(t.name.toLowerCase(), t.id)
  }
  if (type === 'STUDENTS' || type === 'FACULTY' || type === 'ENROLMENTS') {
    const users = await prisma.user.findMany({
      where: { collegeId },
      select: {
        id: true,
        email: true,
        rollNumber: true,
        deletedAt: true,
        roles: { select: { role: true } },
      },
    })
    for (const u of users) {
      const roles = u.roles.map((r) => r.role)
      lookups.allUsers.push({
        id: u.id,
        email: u.email,
        rollNumber: u.rollNumber,
        deletedAt: u.deletedAt,
        roles,
      })
      if (!u.deletedAt && roles.includes('STUDENT')) {
        lookups.usersByEmail.set(u.email.toLowerCase(), { id: u.id, roles })
      }
    }
  }
  if (type === 'ENROLMENTS') {
    const [subjects, sections, batches] = await Promise.all([
      prisma.subject.findMany({
        where: { collegeId },
        select: { id: true, code: true, termId: true, departmentId: true },
      }),
      prisma.section.findMany({
        where: { collegeId },
        select: { id: true, name: true, batchId: true },
      }),
      prisma.batch.findMany({ where: { collegeId }, select: { id: true, name: true } }),
    ])
    for (const s of subjects) {
      // Same code can exist in different terms — key by code + term.
      lookups.subjectsByCode.set(`${s.code.toLowerCase()}::${s.termId}`, {
        id: s.id,
        departmentId: s.departmentId,
      })
    }
    for (const b of batches) {
      const list = lookups.batchesByName.get(b.name.toLowerCase()) ?? []
      list.push(b.id)
      lookups.batchesByName.set(b.name.toLowerCase(), list)
    }
    for (const s of sections) {
      const list = lookups.sectionsByName.get(s.name.toLowerCase()) ?? []
      list.push({ id: s.id, batchId: s.batchId })
      lookups.sectionsByName.set(s.name.toLowerCase(), list)
    }
  }
  return lookups
}

/**
 * Reference + duplicate validation for rows that already passed shape
 * validation. Returns the rows that may be committed — each carrying
 * the database ids its references resolved to — and the errors for the
 * rest. References are resolved here, once; applyRows re-queries
 * nothing.
 */
export async function validateReferences<T extends ImportType>(
  collegeId: string,
  type: T,
  rows: { line: number; row: ValidatedRow<T> }[],
): Promise<ValidateResult<T>> {
  const lookups = await loadLookups(collegeId, type)
  const valid: ResolvedRow<T>[] = []
  const errors: RowError[] = []

  // College-email rule, same as the invite flow: imported accounts
  // must use the college's email domain (when the college has one).
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: { domain: true },
  })
  const domainSuffix = college?.domain ? `@${college.domain}` : null

  // In-file duplicate detection, keyed by the record's natural key
  // (lowercased — matching is case-insensitive).
  const seen = new Set<string>()
  // Existing records, derived from the single user fetch in
  // loadLookups — no second query. All users of the college, every
  // role, including soft-deleted accounts: the DB unique blocks
  // their email and roll number either way.
  const existingEmails = new Set(lookups.allUsers.map((u) => u.email.toLowerCase()))
  const existingRollNumbers = new Set(
    lookups.allUsers
      .filter((u): u is typeof u & { rollNumber: string } => u.rollNumber !== null)
      .map((u) => u.rollNumber.toLowerCase()),
  )
  const existingSubjectKeys = new Set<string>()
  const existingEnrolments = new Set<string>()
  if (type === 'SUBJECTS') {
    const subjects = await prisma.subject.findMany({
      where: { collegeId },
      select: { code: true, termId: true },
    })
    for (const s of subjects) existingSubjectKeys.add(`${s.code.toLowerCase()}::${s.termId}`)
  }
  if (type === 'ENROLMENTS') {
    const enrolments = await prisma.enrolment.findMany({
      where: { collegeId },
      select: { studentId: true, subjectId: true, termId: true },
    })
    for (const e of enrolments) {
      existingEnrolments.add(`${e.studentId}::${e.subjectId}::${e.termId}`)
    }
  }

  for (const { line, row } of rows) {
    const fail = (field: string, message: string) => errors.push({ row: line, field, message })

    if (type === 'STUDENTS') {
      const r = row as ValidatedRow<'STUDENTS'>
      if (domainSuffix && !r.email.endsWith(domainSuffix)) {
        fail('email', `The email must be a ${college?.domain} college email.`)
        continue
      }
      const departmentId = lookups.departments.get(r.departmentCode.toLowerCase())
      if (!departmentId) {
        fail('departmentCode', `No department with code ${r.departmentCode} at this college.`)
        continue
      }
      if (existingEmails.has(r.email.toLowerCase()) || seen.has(`email:${r.email.toLowerCase()}`)) {
        fail('email', `An account with email ${r.email} already exists at this college.`)
        continue
      }
      if (
        existingRollNumbers.has(r.rollNumber.toLowerCase()) ||
        seen.has(`roll:${r.rollNumber.toLowerCase()}`)
      ) {
        fail('rollNumber', `Roll number ${r.rollNumber} is already used at this college.`)
        continue
      }
      seen.add(`email:${r.email.toLowerCase()}`)
      seen.add(`roll:${r.rollNumber.toLowerCase()}`)
      valid.push({ line, row, resolved: { kind: 'users', departmentId } })
      continue
    }

    if (type === 'FACULTY') {
      const r = row as ValidatedRow<'FACULTY'>
      if (domainSuffix && !r.email.endsWith(domainSuffix)) {
        fail('email', `The email must be a ${college?.domain} college email.`)
        continue
      }
      const departmentId = lookups.departments.get(r.departmentCode.toLowerCase())
      if (!departmentId) {
        fail('departmentCode', `No department with code ${r.departmentCode} at this college.`)
        continue
      }
      if (existingEmails.has(r.email.toLowerCase()) || seen.has(`email:${r.email.toLowerCase()}`)) {
        fail('email', `An account with email ${r.email} already exists at this college.`)
        continue
      }
      seen.add(`email:${r.email.toLowerCase()}`)
      valid.push({ line, row, resolved: { kind: 'users', departmentId } })
      continue
    }

    if (type === 'SUBJECTS') {
      const r = row as ValidatedRow<'SUBJECTS'>
      const departmentId = lookups.departments.get(r.departmentCode.toLowerCase())
      if (!departmentId) {
        fail('departmentCode', `No department with code ${r.departmentCode} at this college.`)
        continue
      }
      const termId = lookups.terms.get(r.termName.toLowerCase())
      if (!termId) {
        fail('termName', `No term named ${r.termName} at this college.`)
        continue
      }
      const key = `${r.code.toLowerCase()}::${termId}`
      if (existingSubjectKeys.has(key) || seen.has(key)) {
        fail('code', `Subject ${r.code} already exists in term ${r.termName}.`)
        continue
      }
      seen.add(key)
      valid.push({ line, row, resolved: { kind: 'subjects', departmentId, termId } })
      continue
    }

    if (type === 'ENROLMENTS') {
      const r = row as ValidatedRow<'ENROLMENTS'>
      const student = lookups.usersByEmail.get(r.studentEmail.toLowerCase())
      if (!student || !student.roles.includes('STUDENT')) {
        fail('studentEmail', `No student with email ${r.studentEmail} at this college.`)
        continue
      }
      const termId = lookups.terms.get(r.termName.toLowerCase())
      if (!termId) {
        fail('termName', `No term named ${r.termName} at this college.`)
        continue
      }
      const subject = lookups.subjectsByCode.get(`${r.subjectCode.toLowerCase()}::${termId}`)
      if (!subject) {
        fail('subjectCode', `No subject with code ${r.subjectCode} in term ${r.termName}.`)
        continue
      }
      const sections = lookups.sectionsByName.get(r.sectionName.toLowerCase()) ?? []
      let candidates = sections
      if (r.batchName) {
        const batches = lookups.batchesByName.get(r.batchName.toLowerCase()) ?? []
        if (batches.length === 0) {
          fail('batchName', `No batch named ${r.batchName} at this college.`)
          continue
        }
        if (batches.length > 1) {
          fail(
            'batchName',
            `Batch ${r.batchName} exists in more than one programme — rename one of them before importing.`,
          )
          continue
        }
        candidates = sections.filter((s) => s.batchId === batches[0])
      }
      if (candidates.length === 0) {
        fail(
          'sectionName',
          r.batchName
            ? `No section named ${r.sectionName} in batch ${r.batchName}.`
            : `No section named ${r.sectionName} at this college.`,
        )
        continue
      }
      if (candidates.length > 1) {
        fail(
          'sectionName',
          `Section ${r.sectionName} exists in more than one batch — add batchName to say which one.`,
        )
        continue
      }
      const section = candidates[0]
      const key = `${student.id}::${subject.id}::${termId}`
      if (existingEnrolments.has(key) || seen.has(key)) {
        fail(
          'studentEmail',
          `${r.studentEmail} is already enrolled in ${r.subjectCode} for ${r.termName}.`,
        )
        continue
      }
      seen.add(key)
      valid.push({
        line,
        row,
        resolved: {
          kind: 'enrolments',
          studentId: student.id,
          subjectId: subject.id,
          sectionId: section.id,
          batchId: section.batchId,
          termId,
        },
      })
      continue
    }
  }

  return { valid, errors }
}

// ---------------------------------------------------------------------------
// Applying rows (commit)
// ---------------------------------------------------------------------------

export type ApplyOutcome = {
  successRows: number
  errors: RowError[]
  warnings: { row: number; message: string }[]
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

/**
 * Apply the validated rows, one transaction per row. Uses the ids
 * validation already resolved — nothing is re-queried here. Returns
 * how many landed and the rows that failed at write time (races, not
 * validation — validation already ran). Never throws for a row-level
 * failure.
 */
export async function applyRows<T extends ImportType>(
  ctx: Ctx,
  type: T,
  rows: ResolvedRow<T>[],
): Promise<ApplyOutcome> {
  let successRows = 0
  const errors: RowError[] = []
  const warnings: { row: number; message: string }[] = []

  for (const { line, row, resolved } of rows) {
    try {
      if (resolved.kind === 'users') {
        const r = row as ValidatedRow<'STUDENTS'> | ValidatedRow<'FACULTY'>
        const role = type === 'STUDENTS' ? 'STUDENT' : 'FACULTY'
        // One transaction: the invite helper writes the user, role and
        // credential account together with the CSV's profile fields.
        await createInvitedUser(
          ctx.collegeId,
          { name: r.name, email: r.email, role },
          {
            departmentId: resolved.departmentId,
            ...(type === 'STUDENTS'
              ? {
                  rollNumber: (r as ValidatedRow<'STUDENTS'>).rollNumber,
                  phone: (r as ValidatedRow<'STUDENTS'>).phone || null,
                }
              : { phone: (r as ValidatedRow<'FACULTY'>).phone || null }),
          },
        )
        try {
          await sendInviteEmail(r.email)
        } catch {
          warnings.push({
            row: line,
            message: `Account created for ${r.email}, but the activation email could not be sent — re-send the invite from the Invite page.`,
          })
        }
      } else if (resolved.kind === 'subjects') {
        const r = row as ValidatedRow<'SUBJECTS'>
        await prisma.subject.create({
          data: {
            collegeId: ctx.collegeId,
            departmentId: resolved.departmentId,
            termId: resolved.termId,
            code: r.code,
            name: r.name,
            credits: r.credits ?? null,
            color: r.color || null,
          },
        })
      } else {
        await prisma.enrolment.create({
          data: {
            collegeId: ctx.collegeId,
            studentId: resolved.studentId,
            subjectId: resolved.subjectId,
            sectionId: resolved.sectionId,
            batchId: resolved.batchId,
            termId: resolved.termId,
            status: 'ACTIVE',
          },
        })
      }
      successRows++
    } catch (error) {
      if (isUniqueViolation(error)) {
        errors.push({
          row: line,
          field: 'row',
          message: 'This record already exists — it was added after the preview ran.',
        })
      } else {
        errors.push({
          row: line,
          field: 'row',
          message: 'Could not save this row — try the import again.',
        })
      }
    }
  }

  return { successRows, errors, warnings }
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export async function auditImport(
  ctx: Ctx,
  jobId: string,
  type: ImportType,
  counts: { totalRows: number; successRows: number; errorRows: number },
): Promise<void> {
  await writeAudit({
    collegeId: ctx.collegeId,
    actorId: ctx.actorId,
    action: 'CSV_IMPORT',
    entityType: 'ImportJob',
    entityId: jobId,
    newValue: { type, ...counts },
    impersonation: ctx.impersonation,
  })
}
