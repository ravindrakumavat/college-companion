'use server'

import { createHash } from 'node:crypto'
import { z } from 'zod'

import { requireCollegeAdmin, impersonationMarker } from '@/lib/auth-server'
import { checkStudentLimit } from '@/lib/platform-data'
import { prisma } from '@/lib/prisma'
import { fileFrom } from '@/lib/form-data'
import { MAX_CSV_BYTES, parseCsvFile, validateRowShape } from '@/lib/imports/csv'
import { applyRows, auditImport, validateReferences } from '@/lib/imports/apply'

import type { ImportType } from '@prisma/client'
import type { ParsedRow, RowError, ValidatedRow } from '@/lib/imports/csv'
import type { ResolvedRow } from '@/lib/imports/apply'

// CSV import Server Actions (Phase 1, T4). Every action re-verifies the
// session and the COLLEGE_ADMIN role against the database, scoped to
// the admin's college — the client is never trusted.
//
// Two-step flow, both steps server-side:
//   1. previewImport — parse + validate every row, write NOTHING
//      except the ImportJob record itself (status PENDING, the
//      dry-run state) — and only when at least one row is valid; a
//      fully-invalid preview creates no job. Returns the preview:
//      counts + per-row errors.
//   2. commitImport — the admin re-sends the same file; the server
//      re-parses and re-validates it (the preview's data is never
//      trusted), then applies the valid rows one transaction per row.
//      The file is accepted only if its SHA-256 matches the hash
//      stored at preview, so an edited file with the same name and
//      row count cannot commit data the preview never showed. The
//      job is claimed atomically (PENDING → PROCESSING in one
//      conditional update) so two concurrent commits cannot both run.
//      The job moves to COMPLETED with the final counts.
//
// The uploaded CSV is never stored as a student file and never leaves
// the request: it is parsed from memory and discarded. The error
// report is built from the preview/commit result in the browser.
//
// Both actions return { ok, message } on every path — unexpected
// failures are caught and reported, never thrown, so the form cannot
// be left stuck on a spinner.

const typeSchema = z.enum(['STUDENTS', 'FACULTY', 'SUBJECTS', 'ENROLMENTS'])

function checkCsvFile(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.csv')) {
    return 'Only .csv files can be imported.'
  }
  if (file.size > MAX_CSV_BYTES) {
    return `The file is ${Math.round(file.size / 1024 / 1024)} MB — the limit is ${MAX_CSV_BYTES / 1024 / 1024} MB per import.`
  }
  return null
}

function contentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export type PreviewResult = {
  ok: boolean
  message: string
  jobId?: string
  type?: ImportType
  fileName?: string
  totalRows?: number
  validRows?: number
  errorRows?: number
  errors?: RowError[]
  rows?: { line: number; data: ParsedRow }[]
}

export type CommitResult = {
  ok: boolean
  message: string
  successRows?: number
  errorRows?: number
  errors?: RowError[]
  warnings?: { row: number; message: string }[]
  rows?: { line: number; data: ParsedRow }[]
}

async function validateAll<T extends ImportType>(
  collegeId: string,
  type: T,
  rows: { line: number; data: ParsedRow }[],
): Promise<{
  valid: ResolvedRow<T>[]
  errors: RowError[]
}> {
  const shapeValid: { line: number; row: ValidatedRow<T> }[] = []
  const errors: RowError[] = []
  for (const { line, data } of rows) {
    const checked = validateRowShape(type, line, data)
    if (checked.ok) shapeValid.push({ line, row: checked.row })
    else errors.push(...checked.errors)
  }
  const refChecked = await validateReferences(collegeId, type, shapeValid)
  return { valid: refChecked.valid, errors: [...errors, ...refChecked.errors] }
}

export async function previewImport(formData: FormData): Promise<PreviewResult> {
  const ctx = await requireCollegeAdmin()
  if (!ctx) {
    return { ok: false, message: 'Your account belongs to no college.' }
  }
  try {
    const type = typeSchema.safeParse(formData.get('type'))
    if (!type.success) return { ok: false, message: 'Pick what to import first.' }
    const file = fileFrom(formData, 'file')
    if (!file) return { ok: false, message: 'Choose a CSV file to import.' }
    const fileError = checkCsvFile(file)
    if (fileError) return { ok: false, message: fileError }

    const text = await file.text()
    const parsed = parseCsvFile(text, type.data)
    if (!parsed.ok) return { ok: false, message: parsed.message }

    const { valid, errors } = await validateAll(ctx.collegeId, type.data, parsed.rows)
    // No job when nothing is valid: there is nothing to commit, so a
    // fully-invalid preview leaves no PENDING job behind. A preview
    // with valid rows stays as a PENDING history entry until committed.
    const job =
      valid.length > 0
        ? await prisma.importJob.create({
            data: {
              collegeId: ctx.collegeId,
              type: type.data,
              fileName: file.name,
              contentHash: contentHash(text),
              status: 'PENDING',
              totalRows: parsed.rows.length,
              successRows: 0,
              errorRows: errors.length,
              createdById: ctx.user.id,
            },
          })
        : null
    return {
      ok: true,
      message:
        valid.length === 0
          ? 'Every row has a problem — fix the file and upload it again.'
          : `${valid.length} of ${parsed.rows.length} rows are ready to import.`,
      jobId: job?.id,
      type: type.data,
      fileName: file.name,
      totalRows: parsed.rows.length,
      validRows: valid.length,
      errorRows: errors.length,
      errors,
      rows: parsed.rows,
    }
  } catch {
    return { ok: false, message: 'Could not check the file — try again.' }
  }
}

export async function commitImport(formData: FormData): Promise<CommitResult> {
  const ctx = await requireCollegeAdmin()
  if (!ctx) {
    return { ok: false, message: 'Your account belongs to no college.' }
  }
  try {
    const jobId = formData.get('jobId')
    if (typeof jobId !== 'string' || !jobId) {
      return { ok: false, message: 'Preview the file first — there is no import to commit.' }
    }
    const job = await prisma.importJob.findFirst({
      where: { id: jobId, collegeId: ctx.collegeId },
    })
    if (!job) return { ok: false, message: 'That import no longer exists.' }
    if (job.status !== 'PENDING') {
      return { ok: false, message: 'This import was already committed.' }
    }
    const file = fileFrom(formData, 'file')
    if (!file) return { ok: false, message: 'The file is missing — upload it again.' }
    const fileError = checkCsvFile(file)
    if (fileError) return { ok: false, message: fileError }
    if (file.name !== job.fileName) {
      return {
        ok: false,
        message: 'This is a different file from the preview — upload the previewed file again.',
      }
    }

    // Re-parse + re-validate: the preview's verdict is never trusted for
    // the write. The content hash is the guard — an edited value (or a
    // different file with the same name and row count) commits data the
    // preview never showed. Jobs created before the hash existed fall
    // back to the row-count check.
    const text = await file.text()
    const parsed = parseCsvFile(text, job.type)
    if (!parsed.ok) return { ok: false, message: parsed.message }
    if (job.contentHash) {
      if (contentHash(text) !== job.contentHash) {
        return {
          ok: false,
          message: 'The file changed since the preview — upload it again to preview it first.',
        }
      }
    } else if (parsed.rows.length !== job.totalRows) {
      return {
        ok: false,
        message: 'The file changed since the preview — upload it again to preview it first.',
      }
    }

    // Claim the job atomically: the PENDING check above and this
    // update are separate statements, so two concurrent commits could
    // both pass it — the conditional update is the real guard.
    const claimed = await prisma.importJob.updateMany({
      where: { id: job.id, status: 'PENDING' },
      data: { status: 'PROCESSING' },
    })
    if (claimed.count !== 1) {
      return { ok: false, message: 'This import was already committed.' }
    }

    try {
      const { valid, errors } = await validateAll(ctx.collegeId, job.type, parsed.rows)
      // Student limit (S1): refuse the whole commit when the valid
      // rows would pass the plan's student limit. The job goes back
      // to PENDING (not FAILED) so the admin can retry after the
      // limit is raised — nothing was applied yet.
      if (job.type === 'STUDENTS') {
        const limitError = await checkStudentLimit(ctx.collegeId, valid.length)
        if (limitError) {
          await prisma.importJob.update({
            where: { id: job.id },
            data: { status: 'PENDING' },
          })
          return { ok: false, message: limitError }
        }
      }
      const outcome = await applyRows(
        { collegeId: ctx.collegeId, actorId: ctx.user.id, impersonation: impersonationMarker(ctx) },
        job.type,
        valid,
      )
      const allErrors = [...errors, ...outcome.errors]
      await prisma.importJob.update({
        where: { id: job.id },
        data: {
          status: 'COMPLETED',
          successRows: outcome.successRows,
          errorRows: allErrors.length,
        },
      })
      // An audit failure must never flip a successful import to
      // FAILED: the rows already landed, so a failed audit is logged
      // and the import still reports what happened.
      try {
        await auditImport(
          {
            collegeId: ctx.collegeId,
            actorId: ctx.user.id,
            impersonation: impersonationMarker(ctx),
          },
          job.id,
          job.type,
          {
            totalRows: parsed.rows.length,
            successRows: outcome.successRows,
            errorRows: allErrors.length,
          },
        )
      } catch (error) {
        console.error('Import audit failed (import itself succeeded):', error)
      }
      return {
        ok: true,
        message:
          outcome.successRows === 0
            ? 'Nothing was imported — every row had a problem.'
            : `Imported ${outcome.successRows} of ${parsed.rows.length} rows.` +
              (allErrors.length > 0 ? ` ${allErrors.length} rows had problems.` : ''),
        successRows: outcome.successRows,
        errorRows: allErrors.length,
        errors: allErrors,
        warnings: outcome.warnings,
        rows: parsed.rows,
      }
    } catch {
      await prisma.importJob.update({
        where: { id: job.id },
        data: { status: 'FAILED' },
      })
      // Rows are applied one at a time, so a crash mid-commit may have
      // saved some rows already — never claim nothing was committed.
      return {
        ok: false,
        message: 'The import failed part-way — check what landed before trying again.',
      }
    }
  } catch {
    return { ok: false, message: 'Something went wrong — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Job history (admin import page)
// ---------------------------------------------------------------------------

export type ImportJobSummary = {
  id: string
  type: ImportType
  fileName: string
  status: string
  totalRows: number
  successRows: number
  errorRows: number
  createdAt: string
  createdBy: string | null
}

export async function getImportJobs(): Promise<ImportJobSummary[]> {
  const ctx = await requireCollegeAdmin()
  if (!ctx) return []
  const jobs = await prisma.importJob.findMany({
    where: { collegeId: ctx.collegeId },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      type: true,
      fileName: true,
      status: true,
      totalRows: true,
      successRows: true,
      errorRows: true,
      createdAt: true,
      createdBy: { select: { name: true } },
    },
  })
  return jobs.map((j) => ({
    id: j.id,
    type: j.type,
    fileName: j.fileName,
    status: j.status,
    totalRows: j.totalRows,
    successRows: j.successRows,
    errorRows: j.errorRows,
    createdAt: j.createdAt.toISOString(),
    createdBy: j.createdBy?.name ?? null,
  }))
}
