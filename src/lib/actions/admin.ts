'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { requireCollegeAdmin, type CollegeAdminContext } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { prisma } from '@/lib/prisma'

import { Prisma } from '@prisma/client'
import type { ActionResult } from '@/lib/action-result'
import { bestEffort } from '@/lib/action-result'

// Admin Server Actions (Phase 2, A1). Every action re-verifies the
// session and the COLLEGE_ADMIN role against the database, scoped to
// the admin's college — the client is never trusted. Every input goes
// through Zod. Every result is { ok, message } so the UI can show it
// as-is.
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
const SUBJECT_COLORS = ['sky', 'violet', 'emerald', 'amber', 'rose', 'cyan'] as const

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
