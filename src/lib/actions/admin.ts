'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { auth } from '@/lib/auth'
import {
  impersonationMarker,
  requireCollegeAdmin,
  type CollegeAdminContext,
} from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { resendInviteEmail } from '@/lib/invite'
import { isEmailConfigured } from '@/lib/email'
import { prisma } from '@/lib/prisma'

import { Prisma } from '@prisma/client'
import type { Role } from '@prisma/client'
import type { ActionResult } from '@/lib/action-result'
import { bestEffort } from '@/lib/action-result'

// Admin Server Actions (Phase 2, A1 + A2). Every action re-verifies the
// session and the COLLEGE_ADMIN role against the database, scoped to
// the admin's college — the client is never trusted. Every input goes
// through Zod. Every result is { ok, message } so the UI can show it
// as-is.
//
// A1 (structure CRUD) and A2 (user management + promotion) both
// created this file on their own branches; the two versions are
// union-merged here — A1's 21 structure actions above, A2's 8 user
// actions below. Rebase unifications: A2's adminCtx was the same
// one-line wrapper as A1's loadAdmin, so A2's actions now call
// loadAdmin and return the shared NO_COLLEGE; A2's own
// isUniqueViolation (same P2002 check as A1's) was dropped in favour
// of A1's. auditStructure (A1) and auditBestEffort (A2) stay
// separate on purpose — they differ in input type: auditStructure
// takes flat scalar records and maps null to Prisma.JsonNull, while
// auditBestEffort takes arbitrary InputJsonValue because A2's audit
// payloads carry arrays (roles, unmapped subjects).
//
// Structure rules (spec A1):
// - Codes are upper-cased and trimmed; names are trimmed; term dates
//   are validated start < end; batch years are validated.
// - Deletes are refused when dependent records exist, and the refusal
//   names the count and kind of dependents ("Cannot delete — 6
//   subjects and 42 enrolments depend on this term."). No
//   force-delete. Entities with no dependents hard-delete —
//   structure rows have no dispute value; attendance, grades and
//   complaints are never hard-deleted, and their Restrict relations
//   already block the dangerous cases.
// - Terms may overlap in dates; only the active flag is exclusive.
//   Activating a term deactivates the current active term in the same
//   transaction, so the partial unique index never fires as a
//   user-visible error.
// - Faculty assignment changes require the faculty member to hold the
//   FACULTY role at this college and the subject/section/term to
//   belong to this college.

// ---------------------------------------------------------------------------
// Shared helpers.
// ---------------------------------------------------------------------------

/** Load the admin context (requireCollegeAdmin throws for non-admins
 * outside the try, like every other action file). Returns null for a
 * college-less admin account. */
async function loadAdmin(): Promise<CollegeAdminContext | null> {
  return requireCollegeAdmin()
}

const NO_COLLEGE: ActionResult = { ok: false, message: 'Your account belongs to no college.' }

/** The scalar values audit entries carry. Plain `null` is not an
 * InputJsonValue in Prisma 7 — JSON null is `Prisma.JsonNull` — so
 * audit objects are built through `jsonObject` below, which maps
 * null to JsonNull and drops undefined. */
type AuditScalar = string | number | boolean | null

function jsonObject(values: Record<string, AuditScalar | undefined>): Prisma.InputJsonObject {
  const out: Record<string, Prisma.InputJsonValue> = {}
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue
    // Prisma.JsonNull is how JSON null is stored; the cast is needed
    // because the InputJsonValue type does not list the JsonNull
    // class, even though the client serialises it to null.
    out[key] = value === null ? (Prisma.JsonNull as unknown as Prisma.InputJsonValue) : value
  }
  return out as Prisma.InputJsonObject
}

async function auditStructure(
  admin: CollegeAdminContext,
  action: string,
  entityType: string,
  entityId: string,
  previousValue?: Record<string, AuditScalar | undefined>,
  newValue?: Record<string, AuditScalar | undefined>,
): Promise<void> {
  await bestEffort(`audit ${action}`, () =>
    writeAudit({
      collegeId: admin.collegeId,
      actorId: admin.user.id,
      impersonation: impersonationMarker(admin),
      action,
      entityType,
      entityId,
      previousValue: previousValue ? jsonObject(previousValue) : undefined,
      newValue: newValue ? jsonObject(newValue) : undefined,
    }),
  )
}

type DependentCount = { count: number; one: string; many: string }

/** "Cannot delete — 6 subjects and 42 enrolments depend on this
 * term." Returns null when nothing depends on the row. */
function dependentRefusal(label: string, counts: DependentCount[]): string | null {
  const parts = counts
    .filter((c) => c.count > 0)
    .map((c) => `${c.count} ${c.count === 1 ? c.one : c.many}`)
  if (parts.length === 0) return null
  const joined =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  return `Cannot delete — ${joined} depend on this ${label}.`
}

const nameField = (label: string) =>
  z.string().trim().min(1, `${label} is required.`).max(100, `${label} is too long.`)

const codeField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(12, `${label} is too long.`)
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z0-9][A-Z0-9-]*$/.test(v), 'Use letters, numbers and hyphens.')

const idField = z.string().min(1)

/** Optional integer from FormData: blank means absent; anything else
 * must parse as an integer or the schema fails. */
function optionalInt(raw: FormDataEntryValue | null): number | undefined {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined
  const n = Number(raw)
  return Number.isInteger(n) ? n : Number.NaN
}

function requiredInt(raw: FormDataEntryValue | null): number {
  if (typeof raw !== 'string' || raw.trim() === '') return Number.NaN
  const n = Number(raw)
  return Number.isInteger(n) ? n : Number.NaN
}

const dateField = (label: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a date.`)
    .refine((s) => {
      // `new Date('2026-02-30…')` silently rolls over to Mar 2, so a
      // regex + NaN check is not enough — the day must round-trip.
      const [y, m, d] = s.split('-').map(Number)
      const date = new Date(Date.UTC(y, m - 1, d))
      return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
    }, `${label} is not a valid date.`)
    .transform((s) => new Date(`${s}T00:00:00.000Z`))

/** True when Prisma reports a unique-constraint violation — the
 * backstop for the duplicate race: two admins creating the same
 * code/name at once, where the pre-check passes for both and the
 * unique fires for one. Callers map it to the same friendly
 * already-exists message as the pre-check, not a crash. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

/** The subject colours the seed uses. The form offers exactly these;
 * the server rejects anything else so a forged request cannot store
 * a colour the UI cannot render. */
const SUBJECT_COLORS = ['sky', 'teal', 'emerald', 'amber', 'rose', 'cyan'] as const

async function findDuplicateCode(
  model: 'department' | 'programme' | 'subject' | 'term',
  collegeId: string,
  code: string,
  termId?: string,
  excludeId?: string,
): Promise<boolean> {
  const insensitive = { equals: code, mode: 'insensitive' as const }
  switch (model) {
    case 'department': {
      const row = await prisma.department.findFirst({
        where: { collegeId, code: insensitive, ...(excludeId ? { id: { not: excludeId } } : {}) },
        select: { id: true },
      })
      return row !== null
    }
    case 'programme': {
      const row = await prisma.programme.findFirst({
        where: { collegeId, code: insensitive, ...(excludeId ? { id: { not: excludeId } } : {}) },
        select: { id: true },
      })
      return row !== null
    }
    case 'subject': {
      const row = await prisma.subject.findFirst({
        where: {
          collegeId,
          termId: termId ?? '',
          code: insensitive,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      })
      return row !== null
    }
    case 'term': {
      const row = await prisma.term.findFirst({
        where: {
          collegeId,
          name: insensitive,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      })
      return row !== null
    }
  }
}

/** The changed fields between two flat records, for the audit
 * previous/new values. Returns null when nothing changed. */
function changedFields(
  before: Record<string, AuditScalar | undefined>,
  after: Record<string, AuditScalar | undefined>,
): {
  previous: Record<string, AuditScalar | undefined>
  next: Record<string, AuditScalar | undefined>
} | null {
  const previous: Record<string, AuditScalar | undefined> = {}
  const next: Record<string, AuditScalar | undefined> = {}
  for (const key of Object.keys(after)) {
    if (before[key] !== after[key]) {
      previous[key] = before[key]
      next[key] = after[key]
    }
  }
  if (Object.keys(next).length === 0) return null
  return { previous, next }
}

// ---------------------------------------------------------------------------
// Departments.
// ---------------------------------------------------------------------------

const departmentSchema = z.object({ name: nameField('Name'), code: codeField('Code') })

export async function createDepartment(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = departmentSchema.safeParse({
      name: formData.get('name'),
      code: formData.get('code'),
    })
    if (!parsed.success) return { ok: false, message: 'That department looks incomplete.' }
    if (await findDuplicateCode('department', admin.collegeId, parsed.data.code)) {
      return { ok: false, message: `A department with code ${parsed.data.code} already exists.` }
    }
    let row
    try {
      row = await prisma.department.create({
        data: { collegeId: admin.collegeId, name: parsed.data.name, code: parsed.data.code },
      })
    } catch (error) {
      // Backstop for the unique race: the pre-check passed for two
      // admins at once, the unique fires for one. Same message as
      // the pre-check, not a crash.
      if (isUniqueViolation(error)) {
        return {
          ok: false,
          message: `A department with code ${parsed.data.code} already exists.`,
        }
      }
      throw error
    }
    await auditStructure(admin, 'STRUCTURE_CREATED', 'Department', row.id, undefined, {
      name: row.name,
      code: row.code,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Department ${row.code} created.` }
  } catch {
    return { ok: false, message: 'Could not create that department — try again.' }
  }
}

const updateDepartmentSchema = departmentSchema.extend({ id: idField })

export async function updateDepartment(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = updateDepartmentSchema.safeParse({
      id: formData.get('id'),
      name: formData.get('name'),
      code: formData.get('code'),
    })
    if (!parsed.success) return { ok: false, message: 'That department looks incomplete.' }
    const row = await prisma.department.findFirst({
      where: { id: parsed.data.id, collegeId: admin.collegeId },
    })
    if (!row) return { ok: false, message: 'That department is not available.' }
    if (
      await findDuplicateCode('department', admin.collegeId, parsed.data.code, undefined, row.id)
    ) {
      return { ok: false, message: `A department with code ${parsed.data.code} already exists.` }
    }
    const changes = changedFields(
      { name: row.name, code: row.code },
      { name: parsed.data.name, code: parsed.data.code },
    )
    if (!changes) return { ok: true, message: 'Nothing changed.' }
    await prisma.department.update({
      where: { id: row.id },
      data: { name: parsed.data.name, code: parsed.data.code },
    })
    await auditStructure(
      admin,
      'STRUCTURE_UPDATED',
      'Department',
      row.id,
      changes.previous,
      changes.next,
    )
    revalidatePath('/admin/structure')
    return { ok: true, message: `Department ${parsed.data.code} updated.` }
  } catch {
    return { ok: false, message: 'Could not update that department — try again.' }
  }
}

export async function deleteDepartment(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const id = idField.safeParse(formData.get('id'))
    if (!id.success) return { ok: false, message: 'That department is not available.' }
    const row = await prisma.department.findFirst({
      where: { id: id.data, collegeId: admin.collegeId },
      include: {
        _count: {
          select: {
            programmes: true,
            subjects: true,
            // Live users only — a soft-deleted user must not block a delete.
            members: { where: { deletedAt: null } },
          },
        },
      },
    })
    if (!row) return { ok: false, message: 'That department is not available.' }
    const refusal = dependentRefusal('department', [
      { count: row._count.programmes, one: 'programme', many: 'programmes' },
      { count: row._count.subjects, one: 'subject', many: 'subjects' },
      { count: row._count.members, one: 'user', many: 'users' },
    ])
    if (refusal) return { ok: false, message: refusal }
    await prisma.department.delete({ where: { id: row.id } })
    await auditStructure(admin, 'STRUCTURE_DELETED', 'Department', row.id, {
      name: row.name,
      code: row.code,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Department ${row.code} deleted.` }
  } catch {
    return { ok: false, message: 'Could not delete that department — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Programmes.
// ---------------------------------------------------------------------------

const programmeSchema = z.object({
  name: nameField('Name'),
  code: codeField('Code'),
  departmentId: idField,
  durationYears: z.number().int().min(1).max(10).optional(),
})

export async function createProgramme(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = programmeSchema.safeParse({
      name: formData.get('name'),
      code: formData.get('code'),
      departmentId: formData.get('departmentId'),
      durationYears: optionalInt(formData.get('durationYears')),
    })
    if (!parsed.success) return { ok: false, message: 'That programme looks incomplete.' }
    const department = await prisma.department.findFirst({
      where: { id: parsed.data.departmentId, collegeId: admin.collegeId },
      select: { id: true },
    })
    if (!department) return { ok: false, message: 'That department is not available.' }
    if (await findDuplicateCode('programme', admin.collegeId, parsed.data.code)) {
      return { ok: false, message: `A programme with code ${parsed.data.code} already exists.` }
    }
    let row
    try {
      row = await prisma.programme.create({
        data: {
          collegeId: admin.collegeId,
          name: parsed.data.name,
          code: parsed.data.code,
          departmentId: department.id,
          durationYears: parsed.data.durationYears ?? null,
        },
      })
    } catch (error) {
      // Backstop for the unique race (see createDepartment).
      if (isUniqueViolation(error)) {
        return {
          ok: false,
          message: `A programme with code ${parsed.data.code} already exists.`,
        }
      }
      throw error
    }
    await auditStructure(admin, 'STRUCTURE_CREATED', 'Programme', row.id, undefined, {
      name: row.name,
      code: row.code,
      departmentId: row.departmentId,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Programme ${row.code} created.` }
  } catch {
    return { ok: false, message: 'Could not create that programme — try again.' }
  }
}

const updateProgrammeSchema = programmeSchema.extend({ id: idField })

export async function updateProgramme(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = updateProgrammeSchema.safeParse({
      id: formData.get('id'),
      name: formData.get('name'),
      code: formData.get('code'),
      departmentId: formData.get('departmentId'),
      durationYears: optionalInt(formData.get('durationYears')),
    })
    if (!parsed.success) return { ok: false, message: 'That programme looks incomplete.' }
    const row = await prisma.programme.findFirst({
      where: { id: parsed.data.id, collegeId: admin.collegeId },
    })
    if (!row) return { ok: false, message: 'That programme is not available.' }
    const department = await prisma.department.findFirst({
      where: { id: parsed.data.departmentId, collegeId: admin.collegeId },
      select: { id: true },
    })
    if (!department) return { ok: false, message: 'That department is not available.' }
    if (
      await findDuplicateCode('programme', admin.collegeId, parsed.data.code, undefined, row.id)
    ) {
      return { ok: false, message: `A programme with code ${parsed.data.code} already exists.` }
    }
    const changes = changedFields(
      {
        name: row.name,
        code: row.code,
        departmentId: row.departmentId,
        durationYears: row.durationYears,
      },
      {
        name: parsed.data.name,
        code: parsed.data.code,
        departmentId: parsed.data.departmentId,
        durationYears: parsed.data.durationYears ?? null,
      },
    )
    if (!changes) return { ok: true, message: 'Nothing changed.' }
    await prisma.programme.update({
      where: { id: row.id },
      data: {
        name: parsed.data.name,
        code: parsed.data.code,
        departmentId: parsed.data.departmentId,
        durationYears: parsed.data.durationYears ?? null,
      },
    })
    await auditStructure(
      admin,
      'STRUCTURE_UPDATED',
      'Programme',
      row.id,
      changes.previous,
      changes.next,
    )
    revalidatePath('/admin/structure')
    return { ok: true, message: `Programme ${parsed.data.code} updated.` }
  } catch {
    return { ok: false, message: 'Could not update that programme — try again.' }
  }
}

export async function deleteProgramme(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const id = idField.safeParse(formData.get('id'))
    if (!id.success) return { ok: false, message: 'That programme is not available.' }
    const row = await prisma.programme.findFirst({
      where: { id: id.data, collegeId: admin.collegeId },
      include: { _count: { select: { batches: true } } },
    })
    if (!row) return { ok: false, message: 'That programme is not available.' }
    const refusal = dependentRefusal('programme', [
      { count: row._count.batches, one: 'batch', many: 'batches' },
    ])
    if (refusal) return { ok: false, message: refusal }
    await prisma.programme.delete({ where: { id: row.id } })
    await auditStructure(admin, 'STRUCTURE_DELETED', 'Programme', row.id, {
      name: row.name,
      code: row.code,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Programme ${row.code} deleted.` }
  } catch {
    return { ok: false, message: 'Could not delete that programme — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Batches.
// ---------------------------------------------------------------------------

const batchSchema = z
  .object({
    name: nameField('Name'),
    programmeId: idField,
    startYear: z.number().int().min(2000).max(2100),
    endYear: z.number().int().min(2000).max(2100).optional(),
  })
  .superRefine((v, issue) => {
    if (v.endYear !== undefined && v.endYear <= v.startYear) {
      issue.addIssue({
        code: 'custom',
        path: ['endYear'],
        message: 'End year must be after start year.',
      })
    }
  })

export async function createBatch(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = batchSchema.safeParse({
      name: formData.get('name'),
      programmeId: formData.get('programmeId'),
      startYear: requiredInt(formData.get('startYear')),
      endYear: optionalInt(formData.get('endYear')),
    })
    if (!parsed.success) return { ok: false, message: 'That batch looks incomplete.' }
    const programme = await prisma.programme.findFirst({
      where: { id: parsed.data.programmeId, collegeId: admin.collegeId },
      select: { id: true },
    })
    if (!programme) return { ok: false, message: 'That programme is not available.' }
    const duplicate = await prisma.batch.findFirst({
      where: {
        collegeId: admin.collegeId,
        programmeId: programme.id,
        name: { equals: parsed.data.name, mode: 'insensitive' },
      },
      select: { id: true },
    })
    if (duplicate) {
      return {
        ok: false,
        message: `A batch named ${parsed.data.name} already exists for this programme.`,
      }
    }
    let row
    try {
      row = await prisma.batch.create({
        data: {
          collegeId: admin.collegeId,
          name: parsed.data.name,
          programmeId: programme.id,
          startYear: parsed.data.startYear,
          endYear: parsed.data.endYear ?? null,
        },
      })
    } catch (error) {
      // Backstop for the unique race (see createDepartment).
      if (isUniqueViolation(error)) {
        return {
          ok: false,
          message: `A batch named ${parsed.data.name} already exists for this programme.`,
        }
      }
      throw error
    }
    await auditStructure(admin, 'STRUCTURE_CREATED', 'Batch', row.id, undefined, {
      name: row.name,
      programmeId: row.programmeId,
      startYear: row.startYear,
      endYear: row.endYear,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Batch ${row.name} created.` }
  } catch {
    return { ok: false, message: 'Could not create that batch — try again.' }
  }
}

const updateBatchSchema = batchSchema.extend({ id: idField })

export async function updateBatch(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = updateBatchSchema.safeParse({
      id: formData.get('id'),
      name: formData.get('name'),
      programmeId: formData.get('programmeId'),
      startYear: requiredInt(formData.get('startYear')),
      endYear: optionalInt(formData.get('endYear')),
    })
    if (!parsed.success) return { ok: false, message: 'That batch looks incomplete.' }
    const row = await prisma.batch.findFirst({
      where: { id: parsed.data.id, collegeId: admin.collegeId },
    })
    if (!row) return { ok: false, message: 'That batch is not available.' }
    const programme = await prisma.programme.findFirst({
      where: { id: parsed.data.programmeId, collegeId: admin.collegeId },
      select: { id: true },
    })
    if (!programme) return { ok: false, message: 'That programme is not available.' }
    const duplicate = await prisma.batch.findFirst({
      where: {
        collegeId: admin.collegeId,
        programmeId: programme.id,
        name: { equals: parsed.data.name, mode: 'insensitive' },
        id: { not: row.id },
      },
      select: { id: true },
    })
    if (duplicate) {
      return {
        ok: false,
        message: `A batch named ${parsed.data.name} already exists for this programme.`,
      }
    }
    const changes = changedFields(
      {
        name: row.name,
        programmeId: row.programmeId,
        startYear: row.startYear,
        endYear: row.endYear,
      },
      {
        name: parsed.data.name,
        programmeId: parsed.data.programmeId,
        startYear: parsed.data.startYear,
        endYear: parsed.data.endYear ?? null,
      },
    )
    if (!changes) return { ok: true, message: 'Nothing changed.' }
    await prisma.batch.update({
      where: { id: row.id },
      data: {
        name: parsed.data.name,
        programmeId: parsed.data.programmeId,
        startYear: parsed.data.startYear,
        endYear: parsed.data.endYear ?? null,
      },
    })
    await auditStructure(
      admin,
      'STRUCTURE_UPDATED',
      'Batch',
      row.id,
      changes.previous,
      changes.next,
    )
    revalidatePath('/admin/structure')
    return { ok: true, message: `Batch ${parsed.data.name} updated.` }
  } catch {
    return { ok: false, message: 'Could not update that batch — try again.' }
  }
}

export async function deleteBatch(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const id = idField.safeParse(formData.get('id'))
    if (!id.success) return { ok: false, message: 'That batch is not available.' }
    const row = await prisma.batch.findFirst({
      where: { id: id.data, collegeId: admin.collegeId },
      include: { _count: { select: { sections: true, enrolments: true } } },
    })
    if (!row) return { ok: false, message: 'That batch is not available.' }
    const refusal = dependentRefusal('batch', [
      { count: row._count.sections, one: 'section', many: 'sections' },
      { count: row._count.enrolments, one: 'enrolment', many: 'enrolments' },
    ])
    if (refusal) return { ok: false, message: refusal }
    await prisma.batch.delete({ where: { id: row.id } })
    await auditStructure(admin, 'STRUCTURE_DELETED', 'Batch', row.id, {
      name: row.name,
      programmeId: row.programmeId,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Batch ${row.name} deleted.` }
  } catch {
    return { ok: false, message: 'Could not delete that batch — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Sections.
// ---------------------------------------------------------------------------

const sectionSchema = z.object({ name: nameField('Name'), batchId: idField })

export async function createSection(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = sectionSchema.safeParse({
      name: formData.get('name'),
      batchId: formData.get('batchId'),
    })
    if (!parsed.success) return { ok: false, message: 'That section looks incomplete.' }
    const batch = await prisma.batch.findFirst({
      where: { id: parsed.data.batchId, collegeId: admin.collegeId },
      select: { id: true },
    })
    if (!batch) return { ok: false, message: 'That batch is not available.' }
    const duplicate = await prisma.section.findFirst({
      where: {
        collegeId: admin.collegeId,
        batchId: batch.id,
        name: { equals: parsed.data.name, mode: 'insensitive' },
      },
      select: { id: true },
    })
    if (duplicate) {
      return {
        ok: false,
        message: `A section named ${parsed.data.name} already exists for this batch.`,
      }
    }
    let row
    try {
      row = await prisma.section.create({
        data: { collegeId: admin.collegeId, name: parsed.data.name, batchId: batch.id },
      })
    } catch (error) {
      // Backstop for the unique race (see createDepartment).
      if (isUniqueViolation(error)) {
        return {
          ok: false,
          message: `A section named ${parsed.data.name} already exists for this batch.`,
        }
      }
      throw error
    }
    await auditStructure(admin, 'STRUCTURE_CREATED', 'Section', row.id, undefined, {
      name: row.name,
      batchId: row.batchId,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Section ${row.name} created.` }
  } catch {
    return { ok: false, message: 'Could not create that section — try again.' }
  }
}

const updateSectionSchema = sectionSchema.extend({ id: idField })

export async function updateSection(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = updateSectionSchema.safeParse({
      id: formData.get('id'),
      name: formData.get('name'),
      batchId: formData.get('batchId'),
    })
    if (!parsed.success) return { ok: false, message: 'That section looks incomplete.' }
    const row = await prisma.section.findFirst({
      where: { id: parsed.data.id, collegeId: admin.collegeId },
    })
    if (!row) return { ok: false, message: 'That section is not available.' }
    const batch = await prisma.batch.findFirst({
      where: { id: parsed.data.batchId, collegeId: admin.collegeId },
      select: { id: true },
    })
    if (!batch) return { ok: false, message: 'That batch is not available.' }
    const duplicate = await prisma.section.findFirst({
      where: {
        collegeId: admin.collegeId,
        batchId: batch.id,
        name: { equals: parsed.data.name, mode: 'insensitive' },
        id: { not: row.id },
      },
      select: { id: true },
    })
    if (duplicate) {
      return {
        ok: false,
        message: `A section named ${parsed.data.name} already exists for this batch.`,
      }
    }
    const changes = changedFields(
      { name: row.name, batchId: row.batchId },
      { name: parsed.data.name, batchId: parsed.data.batchId },
    )
    if (!changes) return { ok: true, message: 'Nothing changed.' }
    await prisma.section.update({
      where: { id: row.id },
      data: { name: parsed.data.name, batchId: parsed.data.batchId },
    })
    await auditStructure(
      admin,
      'STRUCTURE_UPDATED',
      'Section',
      row.id,
      changes.previous,
      changes.next,
    )
    revalidatePath('/admin/structure')
    return { ok: true, message: `Section ${parsed.data.name} updated.` }
  } catch {
    return { ok: false, message: 'Could not update that section — try again.' }
  }
}

export async function deleteSection(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const id = idField.safeParse(formData.get('id'))
    if (!id.success) return { ok: false, message: 'That section is not available.' }
    const row = await prisma.section.findFirst({
      where: { id: id.data, collegeId: admin.collegeId },
      include: {
        _count: {
          select: {
            enrolments: true,
            facultyAssignments: true,
            attendanceSessions: { where: { deletedAt: null } },
            assignments: { where: { deletedAt: null } },
            timetableSlots: true,
            // Live files carrying this section id. A SECTION note has
            // no section id of its own — only its file does — so
            // without this count the note would survive the delete
            // while its file 403s for every enrolled student.
            files: { where: { deletedAt: null } },
          },
        },
      },
    })
    if (!row) return { ok: false, message: 'That section is not available.' }
    const refusal = dependentRefusal('section', [
      { count: row._count.enrolments, one: 'enrolment', many: 'enrolments' },
      {
        count: row._count.facultyAssignments,
        one: 'faculty assignment',
        many: 'faculty assignments',
      },
      {
        count: row._count.attendanceSessions,
        one: 'attendance session',
        many: 'attendance sessions',
      },
      { count: row._count.assignments, one: 'assignment', many: 'assignments' },
      { count: row._count.timetableSlots, one: 'timetable slot', many: 'timetable slots' },
      { count: row._count.files, one: 'file', many: 'files' },
    ])
    if (refusal) return { ok: false, message: refusal }
    await prisma.section.delete({ where: { id: row.id } })
    await auditStructure(admin, 'STRUCTURE_DELETED', 'Section', row.id, {
      name: row.name,
      batchId: row.batchId,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Section ${row.name} deleted.` }
  } catch {
    return { ok: false, message: 'Could not delete that section — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Terms.
// ---------------------------------------------------------------------------

const termSchema = z
  .object({
    name: nameField('Name'),
    type: z.enum(['SEMESTER', 'TRIMESTER']),
    startDate: dateField('Start date'),
    endDate: dateField('End date'),
  })
  .superRefine((v, issue) => {
    if (v.endDate <= v.startDate) {
      issue.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'End date must be after start date.',
      })
    }
  })

export async function createTerm(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = termSchema.safeParse({
      name: formData.get('name'),
      type: formData.get('type'),
      startDate: formData.get('startDate'),
      endDate: formData.get('endDate'),
    })
    if (!parsed.success) return { ok: false, message: 'That term looks incomplete.' }
    if (await findDuplicateCode('term', admin.collegeId, parsed.data.name)) {
      return { ok: false, message: `A term named ${parsed.data.name} already exists.` }
    }
    let row
    try {
      row = await prisma.term.create({
        data: {
          collegeId: admin.collegeId,
          name: parsed.data.name,
          type: parsed.data.type,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
        },
      })
    } catch (error) {
      // Backstop for the unique race (see createDepartment).
      if (isUniqueViolation(error)) {
        return { ok: false, message: `A term named ${parsed.data.name} already exists.` }
      }
      throw error
    }
    await auditStructure(admin, 'STRUCTURE_CREATED', 'Term', row.id, undefined, {
      name: row.name,
      type: row.type,
      startDate: row.startDate.toISOString(),
      endDate: row.endDate.toISOString(),
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Term ${row.name} created.` }
  } catch {
    return { ok: false, message: 'Could not create that term — try again.' }
  }
}

const updateTermSchema = termSchema.extend({ id: idField })

export async function updateTerm(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = updateTermSchema.safeParse({
      id: formData.get('id'),
      name: formData.get('name'),
      type: formData.get('type'),
      startDate: formData.get('startDate'),
      endDate: formData.get('endDate'),
    })
    if (!parsed.success) return { ok: false, message: 'That term looks incomplete.' }
    const row = await prisma.term.findFirst({
      where: { id: parsed.data.id, collegeId: admin.collegeId },
    })
    if (!row) return { ok: false, message: 'That term is not available.' }
    if (await findDuplicateCode('term', admin.collegeId, parsed.data.name, undefined, row.id)) {
      return { ok: false, message: `A term named ${parsed.data.name} already exists.` }
    }
    const changes = changedFields(
      {
        name: row.name,
        type: row.type,
        startDate: row.startDate.toISOString(),
        endDate: row.endDate.toISOString(),
      },
      {
        name: parsed.data.name,
        type: parsed.data.type,
        startDate: parsed.data.startDate.toISOString(),
        endDate: parsed.data.endDate.toISOString(),
      },
    )
    if (!changes) return { ok: true, message: 'Nothing changed.' }
    await prisma.term.update({
      where: { id: row.id },
      data: {
        name: parsed.data.name,
        type: parsed.data.type,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
      },
    })
    await auditStructure(admin, 'STRUCTURE_UPDATED', 'Term', row.id, changes.previous, changes.next)
    revalidatePath('/admin/structure')
    return { ok: true, message: `Term ${parsed.data.name} updated.` }
  } catch {
    return { ok: false, message: 'Could not update that term — try again.' }
  }
}

export async function deleteTerm(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const id = idField.safeParse(formData.get('id'))
    if (!id.success) return { ok: false, message: 'That term is not available.' }
    const row = await prisma.term.findFirst({
      where: { id: id.data, collegeId: admin.collegeId },
      include: {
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
    })
    if (!row) return { ok: false, message: 'That term is not available.' }
    // Dependents first: the exit test activates the new term and then
    // tries to delete it, expecting the dependents refusal — an
    // active term with dependents must name them, not the active
    // flag. An active term with no dependents still gets the guard
    // below.
    const refusal = dependentRefusal('term', [
      { count: row._count.subjects, one: 'subject', many: 'subjects' },
      { count: row._count.enrolments, one: 'enrolment', many: 'enrolments' },
      {
        count: row._count.facultyAssignments,
        one: 'faculty assignment',
        many: 'faculty assignments',
      },
      {
        count: row._count.attendanceSessions,
        one: 'attendance session',
        many: 'attendance sessions',
      },
      { count: row._count.assignments, one: 'assignment', many: 'assignments' },
      { count: row._count.timetableSlots, one: 'timetable slot', many: 'timetable slots' },
    ])
    if (refusal) return { ok: false, message: refusal }
    if (row.isActive) {
      return {
        ok: false,
        message: 'Cannot delete — this is the active term. Activate another term first.',
      }
    }
    await prisma.term.delete({ where: { id: row.id } })
    await auditStructure(admin, 'STRUCTURE_DELETED', 'Term', row.id, {
      name: row.name,
      type: row.type,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Term ${row.name} deleted.` }
  } catch {
    return { ok: false, message: 'Could not delete that term — try again.' }
  }
}

/** Activate a term: deactivate the current active term in the same
 * transaction, then activate this one — the partial unique index on
 * (collegeId) WHERE isActive never fires as a user-visible error. */
export async function activateTerm(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const id = idField.safeParse(formData.get('id'))
    if (!id.success) return { ok: false, message: 'That term is not available.' }
    const row = await prisma.term.findFirst({
      where: { id: id.data, collegeId: admin.collegeId },
      select: { id: true, name: true, isActive: true },
    })
    if (!row) return { ok: false, message: 'That term is not available.' }
    if (row.isActive) return { ok: true, message: `${row.name} is already the active term.` }
    const previous = await prisma.term.findFirst({
      where: { collegeId: admin.collegeId, isActive: true },
      select: { id: true, name: true },
    })
    await prisma.$transaction([
      prisma.term.updateMany({
        where: { collegeId: admin.collegeId, isActive: true },
        data: { isActive: false },
      }),
      prisma.term.update({ where: { id: row.id }, data: { isActive: true } }),
    ])
    await auditStructure(admin, 'TERM_ACTIVATED', 'Term', row.id, undefined, {
      termId: row.id,
      deactivatedTermId: previous?.id ?? null,
    })
    revalidatePath('/admin/structure')
    revalidatePath('/admin')
    return { ok: true, message: `${row.name} is now the active term.` }
  } catch {
    return { ok: false, message: 'Could not activate that term — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Subjects.
// ---------------------------------------------------------------------------

const subjectSchema = z.object({
  code: codeField('Code'),
  name: nameField('Name'),
  departmentId: idField,
  termId: idField,
  credits: z.number().int().min(1).max(12).optional(),
  color: z.enum(SUBJECT_COLORS).optional(),
})

export async function createSubject(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const color = formData.get('color')
    const parsed = subjectSchema.safeParse({
      code: formData.get('code'),
      name: formData.get('name'),
      departmentId: formData.get('departmentId'),
      termId: formData.get('termId'),
      credits: optionalInt(formData.get('credits')),
      color: typeof color === 'string' && color !== '' ? color : undefined,
    })
    if (!parsed.success) return { ok: false, message: 'That subject looks incomplete.' }
    const [department, term] = await Promise.all([
      prisma.department.findFirst({
        where: { id: parsed.data.departmentId, collegeId: admin.collegeId },
        select: { id: true },
      }),
      prisma.term.findFirst({
        where: { id: parsed.data.termId, collegeId: admin.collegeId },
        select: { id: true },
      }),
    ])
    if (!department) return { ok: false, message: 'That department is not available.' }
    if (!term) return { ok: false, message: 'That term is not available.' }
    if (await findDuplicateCode('subject', admin.collegeId, parsed.data.code, parsed.data.termId)) {
      return {
        ok: false,
        message: `A subject with code ${parsed.data.code} already exists in this term.`,
      }
    }
    let row
    try {
      row = await prisma.subject.create({
        data: {
          collegeId: admin.collegeId,
          code: parsed.data.code,
          name: parsed.data.name,
          departmentId: department.id,
          termId: term.id,
          credits: parsed.data.credits ?? null,
          color: parsed.data.color ?? null,
        },
      })
    } catch (error) {
      // Backstop for the unique race (see createDepartment).
      if (isUniqueViolation(error)) {
        return {
          ok: false,
          message: `A subject with code ${parsed.data.code} already exists in this term.`,
        }
      }
      throw error
    }
    await auditStructure(admin, 'STRUCTURE_CREATED', 'Subject', row.id, undefined, {
      code: row.code,
      name: row.name,
      departmentId: row.departmentId,
      termId: row.termId,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Subject ${row.code} created.` }
  } catch {
    return { ok: false, message: 'Could not create that subject — try again.' }
  }
}

/** The update schema takes the colour as a plain string: the form
 * offers the six seed colours plus the row's stored colour, so a
 * subject whose colour came from CSV import (any non-seed value)
 * must save without picking a new one. The check in `updateSubject`
 * accepts the stored colour (grandfathered) or a seed colour — no
 * NEW arbitrary colour can be introduced. Create keeps the strict
 * enum in `subjectSchema`. */
const updateSubjectSchema = subjectSchema
  .omit({ color: true })
  .extend({ id: idField, color: z.string().trim().max(20).optional() })

export async function updateSubject(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const color = formData.get('color')
    const parsed = updateSubjectSchema.safeParse({
      id: formData.get('id'),
      code: formData.get('code'),
      name: formData.get('name'),
      departmentId: formData.get('departmentId'),
      termId: formData.get('termId'),
      credits: optionalInt(formData.get('credits')),
      color: typeof color === 'string' && color !== '' ? color : undefined,
    })
    if (!parsed.success) return { ok: false, message: 'That subject looks incomplete.' }
    const row = await prisma.subject.findFirst({
      where: { id: parsed.data.id, collegeId: admin.collegeId },
    })
    if (!row) return { ok: false, message: 'That subject is not available.' }
    // A stored non-seed colour is grandfathered: the edit form offers
    // it back, so saving without changes works. Anything else must be
    // one of the six seed colours — a forged colour is refused here,
    // not silently stored.
    const submittedColor = parsed.data.color
    if (
      submittedColor !== undefined &&
      submittedColor !== row.color &&
      !(SUBJECT_COLORS as readonly string[]).includes(submittedColor)
    ) {
      return { ok: false, message: 'That colour is not available.' }
    }
    const [department, term] = await Promise.all([
      prisma.department.findFirst({
        where: { id: parsed.data.departmentId, collegeId: admin.collegeId },
        select: { id: true },
      }),
      prisma.term.findFirst({
        where: { id: parsed.data.termId, collegeId: admin.collegeId },
        select: { id: true },
      }),
    ])
    if (!department) return { ok: false, message: 'That department is not available.' }
    if (!term) return { ok: false, message: 'That term is not available.' }
    if (
      await findDuplicateCode(
        'subject',
        admin.collegeId,
        parsed.data.code,
        parsed.data.termId,
        row.id,
      )
    ) {
      return {
        ok: false,
        message: `A subject with code ${parsed.data.code} already exists in this term.`,
      }
    }
    const changes = changedFields(
      {
        code: row.code,
        name: row.name,
        departmentId: row.departmentId,
        termId: row.termId,
        credits: row.credits,
        color: row.color,
      },
      {
        code: parsed.data.code,
        name: parsed.data.name,
        departmentId: parsed.data.departmentId,
        termId: parsed.data.termId,
        credits: parsed.data.credits ?? null,
        color: parsed.data.color ?? null,
      },
    )
    if (!changes) return { ok: true, message: 'Nothing changed.' }
    await prisma.subject.update({
      where: { id: row.id },
      data: {
        code: parsed.data.code,
        name: parsed.data.name,
        departmentId: parsed.data.departmentId,
        termId: parsed.data.termId,
        credits: parsed.data.credits ?? null,
        color: parsed.data.color ?? null,
      },
    })
    await auditStructure(
      admin,
      'STRUCTURE_UPDATED',
      'Subject',
      row.id,
      changes.previous,
      changes.next,
    )
    revalidatePath('/admin/structure')
    return { ok: true, message: `Subject ${parsed.data.code} updated.` }
  } catch {
    return { ok: false, message: 'Could not update that subject — try again.' }
  }
}

export async function deleteSubject(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const id = idField.safeParse(formData.get('id'))
    if (!id.success) return { ok: false, message: 'That subject is not available.' }
    const row = await prisma.subject.findFirst({
      where: { id: id.data, collegeId: admin.collegeId },
      include: {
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
    })
    if (!row) return { ok: false, message: 'That subject is not available.' }
    const refusal = dependentRefusal('subject', [
      { count: row._count.enrolments, one: 'enrolment', many: 'enrolments' },
      {
        count: row._count.facultyAssignments,
        one: 'faculty assignment',
        many: 'faculty assignments',
      },
      {
        count: row._count.attendanceSessions,
        one: 'attendance session',
        many: 'attendance sessions',
      },
      { count: row._count.assignments, one: 'assignment', many: 'assignments' },
      { count: row._count.notes, one: 'note', many: 'notes' },
      { count: row._count.timetableSlots, one: 'timetable slot', many: 'timetable slots' },
    ])
    if (refusal) return { ok: false, message: refusal }
    await prisma.subject.delete({ where: { id: row.id } })
    await auditStructure(admin, 'STRUCTURE_DELETED', 'Subject', row.id, {
      code: row.code,
      name: row.name,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `Subject ${row.code} deleted.` }
  } catch {
    return { ok: false, message: 'Could not delete that subject — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Faculty assignments.
// ---------------------------------------------------------------------------

const facultyAssignmentSchema = z.object({
  facultyId: idField,
  subjectId: idField,
  sectionId: idField,
  termId: idField,
})

export async function createFacultyAssignment(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const parsed = facultyAssignmentSchema.safeParse({
      facultyId: formData.get('facultyId'),
      subjectId: formData.get('subjectId'),
      sectionId: formData.get('sectionId'),
      termId: formData.get('termId'),
    })
    if (!parsed.success) return { ok: false, message: 'That assignment looks incomplete.' }
    const [faculty, subject, section, term] = await Promise.all([
      prisma.user.findFirst({
        where: {
          id: parsed.data.facultyId,
          collegeId: admin.collegeId,
          deletedAt: null,
          isActive: true,
          roles: { some: { role: 'FACULTY', collegeId: admin.collegeId } },
        },
        select: { id: true, name: true },
      }),
      prisma.subject.findFirst({
        where: { id: parsed.data.subjectId, collegeId: admin.collegeId },
        select: { id: true, termId: true, code: true },
      }),
      prisma.section.findFirst({
        where: { id: parsed.data.sectionId, collegeId: admin.collegeId },
        select: { id: true },
      }),
      prisma.term.findFirst({
        where: { id: parsed.data.termId, collegeId: admin.collegeId },
        select: { id: true },
      }),
    ])
    if (!faculty) return { ok: false, message: 'That faculty member is not available.' }
    if (!subject) return { ok: false, message: 'That subject is not available.' }
    if (!section) return { ok: false, message: 'That section is not available.' }
    if (!term) return { ok: false, message: 'That term is not available.' }
    if (subject.termId !== term.id) {
      return { ok: false, message: 'That subject belongs to a different term.' }
    }
    const duplicate = await prisma.facultyAssignment.findFirst({
      where: {
        facultyId: faculty.id,
        subjectId: subject.id,
        sectionId: section.id,
        termId: term.id,
      },
      select: { id: true },
    })
    if (duplicate) return { ok: false, message: 'Already assigned.' }
    const row = await prisma.facultyAssignment.create({
      data: {
        collegeId: admin.collegeId,
        facultyId: faculty.id,
        subjectId: subject.id,
        sectionId: section.id,
        termId: term.id,
      },
    })
    await auditStructure(admin, 'FACULTY_ASSIGNED', 'FacultyAssignment', row.id, undefined, {
      facultyId: row.facultyId,
      subjectId: row.subjectId,
      sectionId: row.sectionId,
      termId: row.termId,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `${faculty.name} assigned to ${subject.code}.` }
  } catch (error) {
    // Backstop for the unique race: two admins assigning the same
    // pair at once — the pre-check passes for both, the unique fires
    // for one. Same message as the pre-check, not a crash.
    if (isUniqueViolation(error)) {
      return { ok: false, message: 'Already assigned.' }
    }
    return { ok: false, message: 'Could not create that assignment — try again.' }
  }
}

export async function deleteFacultyAssignment(formData: FormData): Promise<ActionResult> {
  const admin = await loadAdmin()
  if (!admin) return NO_COLLEGE
  try {
    const id = idField.safeParse(formData.get('id'))
    if (!id.success) return { ok: false, message: 'That assignment is not available.' }
    const row = await prisma.facultyAssignment.findFirst({
      where: { id: id.data, collegeId: admin.collegeId },
      include: {
        faculty: { select: { name: true } },
        subject: { select: { code: true } },
      },
    })
    if (!row) return { ok: false, message: 'That assignment is not available.' }
    // History already created stays: attendance sessions keep
    // markedById and grades keep gradedById (SetNull on the user
    // relations, and the assignment row itself is not referenced by
    // any record), so deleting the row only stops future teaching.
    await prisma.facultyAssignment.delete({ where: { id: row.id } })
    await auditStructure(admin, 'FACULTY_UNASSIGNED', 'FacultyAssignment', row.id, {
      facultyId: row.facultyId,
      subjectId: row.subjectId,
      sectionId: row.sectionId,
      termId: row.termId,
    })
    revalidatePath('/admin/structure')
    return { ok: true, message: `${row.faculty.name} unassigned from ${row.subject.code}.` }
  } catch {
    return { ok: false, message: 'Could not remove that assignment — try again.' }
  }
}

// ---------------------------------------------------------------------------
// User management — deactivate/reactivate, reset access, re-send
// invite, roles, promotion (A2).
//
// Session revocation for ANOTHER user is a direct Prisma delete of
// their session rows. Better Auth's revokeUserSessions lives in the
// admin plugin, which this app does not enable — enabling it would
// also expose banUser / impersonateUser / setRole endpoints, and S1
// designs impersonation separately with its own strict rules. Deleting
// the row is exactly what better-auth's own revoke does (see the
// Session model comment), and the dead cookie then fails loadSession
// the same way a revoked-own-session does.
// ---------------------------------------------------------------------------

const userIdSchema = z.object({ userId: z.string().min(1) })

/** Roles an admin may grant or revoke. SUPER_ADMIN is deliberately
 * not in this list — it is never granted or revoked from here. */
const GRANTABLE_ROLES: Role[] = ['STUDENT', 'FACULTY', 'HOD', 'COLLEGE_ADMIN']

const roleSchema = z.object({ userId: z.string().min(1), role: z.string().min(1) })

const promoteSchema = z.object({
  sourceTermId: z.string().min(1),
  targetTermId: z.string().min(1),
  scopeType: z.enum(['section', 'batch']),
  scopeId: z.string().min(1),
})

type TargetUser = {
  id: string
  name: string
  email: string
  isActive: boolean
  mustSetPassword: boolean
  roles: Role[]
}

/** College-scoped target lookup. Null reads as "not found" — the
 * caller never learns whether the id exists at another college. */
async function loadTargetUser(collegeId: string, userId: string): Promise<TargetUser | null> {
  const user = await prisma.user.findFirst({
    where: { id: userId, collegeId },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      mustSetPassword: true,
      roles: { select: { role: true } },
    },
  })
  if (!user) return null
  return { ...user, roles: user.roles.map((r) => r.role) }
}

async function countCollegeAdmins(collegeId: string): Promise<number> {
  return prisma.userRole.count({ where: { collegeId, role: 'COLLEGE_ADMIN' } })
}

/** True when this user is the college's only COLLEGE_ADMIN. */
async function isLastAdmin(collegeId: string, target: TargetUser): Promise<boolean> {
  if (!target.roles.includes('COLLEGE_ADMIN')) return false
  return (await countCollegeAdmins(collegeId)) <= 1
}

function lastAdminMessage(): string {
  return 'This is the last college admin — grant another admin first.'
}

async function auditBestEffort(
  ctx: CollegeAdminContext,
  action: string,
  entityType: string,
  entityId: string,
  previousValue?: Prisma.InputJsonValue,
  newValue?: Prisma.InputJsonValue,
): Promise<void> {
  await bestEffort(`${action} audit`, () =>
    writeAudit({
      collegeId: ctx.collegeId,
      actorId: ctx.user.id,
      impersonation: impersonationMarker(ctx),
      action,
      entityType,
      entityId,
      previousValue,
      newValue,
    }),
  )
}

// ---------------------------------------------------------------------------
// Deactivate / reactivate
// ---------------------------------------------------------------------------

export async function deactivateUser(formData: FormData): Promise<ActionResult> {
  const ctx = await loadAdmin()
  if (!ctx) {
    return NO_COLLEGE
  }
  try {
    const parsed = userIdSchema.safeParse({ userId: formData.get('userId') })
    if (!parsed.success) {
      return { ok: false, message: 'Check the user and try again.' }
    }
    const target = await loadTargetUser(ctx.collegeId, parsed.data.userId)
    if (!target) return { ok: false, message: 'User not found.' }
    if (target.id === ctx.user.id) {
      return { ok: false, message: 'You cannot deactivate your own account.' }
    }
    if (!target.isActive) {
      return { ok: false, message: 'This account is already deactivated.' }
    }
    if (await isLastAdmin(ctx.collegeId, target)) {
      return { ok: false, message: lastAdminMessage() }
    }
    // One transaction: the flag and the session rows change together,
    // so the user is signed out everywhere the moment they are
    // deactivated. Records are never deleted — only isActive flips.
    await prisma.$transaction([
      prisma.user.update({ where: { id: target.id }, data: { isActive: false } }),
      prisma.session.deleteMany({ where: { userId: target.id } }),
    ])
    await auditBestEffort(
      ctx,
      'USER_DEACTIVATED',
      'User',
      target.id,
      { isActive: true },
      { isActive: false },
    )
    return { ok: true, message: `${target.name} has been deactivated and signed out everywhere.` }
  } catch (error) {
    console.error('Deactivating user failed:', error)
    return { ok: false, message: 'Could not deactivate this account — try again.' }
  }
}

export async function reactivateUser(formData: FormData): Promise<ActionResult> {
  const ctx = await loadAdmin()
  if (!ctx) {
    return NO_COLLEGE
  }
  try {
    const parsed = userIdSchema.safeParse({ userId: formData.get('userId') })
    if (!parsed.success) {
      return { ok: false, message: 'Check the user and try again.' }
    }
    const target = await loadTargetUser(ctx.collegeId, parsed.data.userId)
    if (!target) return { ok: false, message: 'User not found.' }
    if (target.isActive) {
      return { ok: false, message: 'This account is already active.' }
    }
    await prisma.user.update({ where: { id: target.id }, data: { isActive: true } })
    await auditBestEffort(
      ctx,
      'USER_REACTIVATED',
      'User',
      target.id,
      { isActive: false },
      { isActive: true },
    )
    return { ok: true, message: `${target.name} has been reactivated.` }
  } catch (error) {
    console.error('Reactivating user failed:', error)
    return { ok: false, message: 'Could not reactivate this account — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Reset access / sign out everywhere
// ---------------------------------------------------------------------------

export async function resetUserAccess(formData: FormData): Promise<ActionResult> {
  const ctx = await loadAdmin()
  if (!ctx) {
    return NO_COLLEGE
  }
  try {
    const parsed = userIdSchema.safeParse({ userId: formData.get('userId') })
    if (!parsed.success) {
      return { ok: false, message: 'Check the user and try again.' }
    }
    const target = await loadTargetUser(ctx.collegeId, parsed.data.userId)
    if (!target) return { ok: false, message: 'User not found.' }
    if (target.mustSetPassword) {
      return {
        ok: false,
        message: 'This account has not been activated yet — re-send the invite instead.',
      }
    }
    if (!target.isActive) {
      return {
        ok: false,
        message: 'This account is deactivated — reactivate it first.',
      }
    }
    // The security action first: revoke every session even if the
    // email then fails. The reset email is never allowed to hold the
    // revocation hostage.
    await prisma.session.deleteMany({ where: { userId: target.id } })
    // Better Auth's requestPasswordReset never throws (it must not
    // reveal whether an account exists), so a missing email service
    // would look like a successful send. Check configuration first
    // and only claim the email went out when it really could.
    let emailSent = isEmailConfigured()
    if (emailSent) {
      try {
        await auth.api.requestPasswordReset({
          body: { email: target.email, redirectTo: '/reset-password' },
        })
      } catch {
        emailSent = false
      }
    }
    await auditBestEffort(ctx, 'ACCESS_RESET', 'User', target.id, undefined, {
      sessionsRevoked: true,
      emailSent,
    })
    if (!emailSent) {
      return {
        ok: true,
        message: `${target.name} has been signed out everywhere, but the reset email could not be sent — no email service is configured.`,
      }
    }
    return {
      ok: true,
      message: `Password-reset email sent to ${target.email}. They have been signed out everywhere.`,
    }
  } catch (error) {
    console.error('Resetting user access failed:', error)
    return { ok: false, message: 'Could not reset access for this account — try again.' }
  }
}

export async function revokeUserSessions(formData: FormData): Promise<ActionResult> {
  const ctx = await loadAdmin()
  if (!ctx) {
    return NO_COLLEGE
  }
  try {
    const parsed = userIdSchema.safeParse({ userId: formData.get('userId') })
    if (!parsed.success) {
      return { ok: false, message: 'Check the user and try again.' }
    }
    const target = await loadTargetUser(ctx.collegeId, parsed.data.userId)
    if (!target) return { ok: false, message: 'User not found.' }
    await prisma.session.deleteMany({ where: { userId: target.id } })
    await auditBestEffort(ctx, 'SESSIONS_REVOKED', 'User', target.id)
    return { ok: true, message: `${target.name} has been signed out on all devices.` }
  } catch (error) {
    console.error('Revoking user sessions failed:', error)
    return { ok: false, message: 'Could not sign this account out everywhere — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Re-send invite (invite-pending accounts)
// ---------------------------------------------------------------------------

export async function resendInvite(formData: FormData): Promise<ActionResult> {
  const ctx = await loadAdmin()
  if (!ctx) {
    return NO_COLLEGE
  }
  try {
    const parsed = userIdSchema.safeParse({ userId: formData.get('userId') })
    if (!parsed.success) {
      return { ok: false, message: 'Check the user and try again.' }
    }
    const target = await loadTargetUser(ctx.collegeId, parsed.data.userId)
    if (!target) return { ok: false, message: 'User not found.' }
    if (!target.mustSetPassword) {
      return { ok: false, message: 'This account is already activated.' }
    }
    try {
      // resendInviteEmail (not sendInviteEmail): resets emailVerified
      // for a stuck invitee who verified an earlier link without
      // being signed in — see lib/invite.ts.
      await resendInviteEmail(target.id, target.email)
    } catch {
      return {
        ok: false,
        message: `Could not send the activation email to ${target.email} — try again.`,
      }
    }
    // The audit payload matches Phase 1's re-send branch in
    // inviteUser ({ email, role, resent: true }) — one shape for the
    // same event, so the log reads the same whichever page re-sent
    // it. No shared helper: Phase 1's branch has the single role off
    // the invite form, while this target carries a role list, so the
    // two branches cannot call one function without inventing a role.
    // The invite role is the user's first role — an invited account
    // holds one role until an admin grants more; a role-less account
    // records none.
    const inviteRole = target.roles[0]
    await auditBestEffort(ctx, 'USER_INVITED', 'User', target.id, undefined, {
      email: target.email,
      ...(inviteRole ? { role: inviteRole } : {}),
      resent: true,
    })
    return { ok: true, message: `Invitation re-sent to ${target.email}.` }
  } catch (error) {
    console.error('Re-sending invite failed:', error)
    return { ok: false, message: 'Could not re-send the invite — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Role grant / revoke
// ---------------------------------------------------------------------------

export async function grantRole(formData: FormData): Promise<ActionResult> {
  const ctx = await loadAdmin()
  if (!ctx) {
    return NO_COLLEGE
  }
  try {
    const parsed = roleSchema.safeParse({
      userId: formData.get('userId'),
      role: formData.get('role'),
    })
    if (!parsed.success) {
      return { ok: false, message: 'Check the user and role and try again.' }
    }
    if (parsed.data.role === 'SUPER_ADMIN') {
      return { ok: false, message: 'Super-admin cannot be granted from here.' }
    }
    if (!GRANTABLE_ROLES.includes(parsed.data.role as Role)) {
      return { ok: false, message: 'Unknown role.' }
    }
    const role = parsed.data.role as Role
    const target = await loadTargetUser(ctx.collegeId, parsed.data.userId)
    if (!target) return { ok: false, message: 'User not found.' }
    if (target.roles.includes(role)) {
      return { ok: false, message: `${target.name} already has the ${roleLabel(role)} role.` }
    }
    await prisma.userRole.create({ data: { collegeId: ctx.collegeId, userId: target.id, role } })
    await auditBestEffort(ctx, 'ROLE_GRANTED', 'User', target.id, undefined, { role })
    return { ok: true, message: `${roleLabel(role)} role granted to ${target.name}.` }
  } catch (error) {
    if (isUniqueViolation(error)) {
      // A concurrent grant landed between the pre-check above and
      // the create — the unique constraint held, so the role is
      // there. Report it as already-held, not a generic failure.
      return { ok: false, message: 'This account already has that role.' }
    }
    console.error('Granting role failed:', error)
    return { ok: false, message: 'Could not grant this role — try again.' }
  }
}

export async function revokeRole(formData: FormData): Promise<ActionResult> {
  const ctx = await loadAdmin()
  if (!ctx) {
    return NO_COLLEGE
  }
  try {
    const parsed = roleSchema.safeParse({
      userId: formData.get('userId'),
      role: formData.get('role'),
    })
    if (!parsed.success) {
      return { ok: false, message: 'Check the user and role and try again.' }
    }
    if (parsed.data.role === 'SUPER_ADMIN') {
      return { ok: false, message: 'Super-admin cannot be revoked from here.' }
    }
    if (!GRANTABLE_ROLES.includes(parsed.data.role as Role)) {
      return { ok: false, message: 'Unknown role.' }
    }
    const role = parsed.data.role as Role
    const target = await loadTargetUser(ctx.collegeId, parsed.data.userId)
    if (!target) return { ok: false, message: 'User not found.' }
    if (!target.roles.includes(role)) {
      return { ok: false, message: `${target.name} does not have the ${roleLabel(role)} role.` }
    }
    if (role === 'COLLEGE_ADMIN' && (await isLastAdmin(ctx.collegeId, target))) {
      return { ok: false, message: lastAdminMessage() }
    }
    await prisma.userRole.deleteMany({
      where: { userId: target.id, role, collegeId: ctx.collegeId },
    })
    await auditBestEffort(ctx, 'ROLE_REVOKED', 'User', target.id, { role }, undefined)
    return { ok: true, message: `${roleLabel(role)} role revoked from ${target.name}.` }
  } catch (error) {
    console.error('Revoking role failed:', error)
    return { ok: false, message: 'Could not revoke this role — try again.' }
  }
}

function roleLabel(role: Role): string {
  return (
    {
      STUDENT: 'Student',
      FACULTY: 'Faculty',
      HOD: 'Head of Department',
      COLLEGE_ADMIN: 'College Admin',
      SUPER_ADMIN: 'Platform Admin',
    } satisfies Record<Role, string>
  )[role]
}

// ---------------------------------------------------------------------------
// Promotion between terms
// ---------------------------------------------------------------------------

export async function promoteStudents(formData: FormData): Promise<ActionResult> {
  const ctx = await loadAdmin()
  if (!ctx) {
    return NO_COLLEGE
  }
  try {
    const parsed = promoteSchema.safeParse({
      sourceTermId: formData.get('sourceTermId'),
      targetTermId: formData.get('targetTermId'),
      scopeType: formData.get('scopeType'),
      scopeId: formData.get('scopeId'),
    })
    if (!parsed.success) {
      return { ok: false, message: 'Check the terms and section or batch and try again.' }
    }
    const { sourceTermId, targetTermId, scopeType, scopeId } = parsed.data
    if (sourceTermId === targetTermId) {
      return { ok: false, message: 'Choose a different target term.' }
    }
    const [sourceTerm, targetTerm, scopeRow] = await Promise.all([
      prisma.term.findFirst({ where: { id: sourceTermId, collegeId: ctx.collegeId } }),
      prisma.term.findFirst({ where: { id: targetTermId, collegeId: ctx.collegeId } }),
      scopeType === 'section'
        ? prisma.section.findFirst({ where: { id: scopeId, collegeId: ctx.collegeId } })
        : prisma.batch.findFirst({ where: { id: scopeId, collegeId: ctx.collegeId } }),
    ])
    if (!sourceTerm || !targetTerm) {
      return { ok: false, message: 'Term not found.' }
    }
    if (!scopeRow) {
      return {
        ok: false,
        message: scopeType === 'section' ? 'Section not found.' : 'Batch not found.',
      }
    }
    const scopeLabel =
      scopeType === 'section' ? `section ${scopeRow.name}` : `batch ${scopeRow.name}`

    const result = await prisma.$transaction(async (tx) => {
      // Every ACTIVE enrolment in the source term for the chosen
      // section (or whole batch). Subjects are per-term, matched by
      // code — the section and batch ids are college-level, so the
      // same ids are valid in the target term.
      const sourceEnrolments = await tx.enrolment.findMany({
        where: {
          collegeId: ctx.collegeId,
          termId: sourceTermId,
          status: 'ACTIVE',
          ...(scopeType === 'section' ? { sectionId: scopeId } : { batchId: scopeId }),
        },
        select: {
          studentId: true,
          sectionId: true,
          batchId: true,
          subject: { select: { code: true } },
        },
      })
      if (sourceEnrolments.length === 0) {
        return { empty: true as const, enrolled: 0, skipped: 0, unmapped: [] as string[] }
      }
      const targetSubjects = await tx.subject.findMany({
        where: { collegeId: ctx.collegeId, termId: targetTermId },
        select: { id: true, code: true },
      })
      const targetByCode = new Map(targetSubjects.map((s) => [s.code, s.id]))
      const unmapped = new Set<string>()
      const wanted: {
        studentId: string
        subjectId: string
        sectionId: string
        batchId: string | null
      }[] = []
      for (const e of sourceEnrolments) {
        const targetSubjectId = targetByCode.get(e.subject.code)
        if (!targetSubjectId) {
          unmapped.add(e.subject.code)
          continue
        }
        wanted.push({
          studentId: e.studentId,
          subjectId: targetSubjectId,
          sectionId: e.sectionId,
          batchId: e.batchId,
        })
      }
      if (wanted.length === 0) {
        return { empty: false as const, enrolled: 0, skipped: 0, unmapped: [...unmapped].sort() }
      }
      const existing = await tx.enrolment.findMany({
        where: {
          collegeId: ctx.collegeId,
          termId: targetTermId,
          studentId: { in: [...new Set(wanted.map((w) => w.studentId))] },
        },
        select: { studentId: true, subjectId: true },
      })
      const existingKeys = new Set(existing.map((e) => `${e.studentId}:${e.subjectId}`))
      const toCreate = wanted.filter((w) => !existingKeys.has(`${w.studentId}:${w.subjectId}`))
      const skipped = wanted.length - toCreate.length
      if (toCreate.length > 0) {
        // skipDuplicates makes the run idempotent against a
        // concurrent promotion of the same scope: both runs can pass
        // the existingKeys pre-check, and the second would otherwise
        // hit a P2002 unique violation and fail generically. The
        // summary counts below come from the pre-check, so a raced
        // row is still counted as enrolled.
        await tx.enrolment.createMany({
          data: toCreate.map((w) => ({
            collegeId: ctx.collegeId,
            studentId: w.studentId,
            subjectId: w.subjectId,
            sectionId: w.sectionId,
            batchId: w.batchId,
            termId: targetTermId,
            status: 'ACTIVE',
          })),
          skipDuplicates: true,
        })
      }
      return {
        empty: false as const,
        enrolled: toCreate.length,
        skipped,
        unmapped: [...unmapped].sort(),
      }
    })

    if (result.empty) {
      return {
        ok: false,
        message: `No active enrolments found in ${sourceTerm.name} for this ${scopeLabel}.`,
      }
    }
    if (result.enrolled === 0 && result.skipped === 0) {
      return { ok: false, message: 'No matching subjects in the target term — create them first.' }
    }
    const summary = `${result.enrolled} enrolled, ${result.skipped} already enrolled — skipped.`
    const unmappedNote =
      result.unmapped.length > 0 ? ` Unmapped subjects: ${result.unmapped.join(', ')}.` : ''
    await auditBestEffort(ctx, 'STUDENTS_PROMOTED', 'Term', targetTermId, undefined, {
      sourceTermId,
      targetTermId,
      scopeType,
      scopeId,
      enrolled: result.enrolled,
      skipped: result.skipped,
      unmapped: result.unmapped,
    })
    return {
      ok: true,
      message: `Promoted ${scopeLabel} from ${sourceTerm.name} to ${targetTerm.name} — ${summary}${unmappedNote}`,
    }
  } catch (error) {
    console.error('Promoting students failed:', error)
    return { ok: false, message: 'Could not promote these students — try again.' }
  }
}
