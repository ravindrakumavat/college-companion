import 'server-only'

import Papa from 'papaparse'
import { z } from 'zod'

import { COLUMN_SPECS, IMPORT_TYPES, MAX_CSV_BYTES, MAX_CSV_ROWS } from './report'

import type { ImportType } from '@prisma/client'
import type { ParsedRow, RowError } from './report'

export type { ParsedRow, RowError }
// Limits and the type list live in report.ts (shared with the client
// form) — re-exported here so existing server imports keep working.
export { IMPORT_TYPES, MAX_CSV_BYTES, MAX_CSV_ROWS }

// CSV import (Phase 1, T4). PapaParse + Zod row validation, downloadable
// templates, dry-run preview, row-level error report. This module is
// pure parsing + shape validation — it never touches the database.
// Reference checks (does this department / term / student exist?) and
// applying rows live in src/lib/imports/apply.ts.
//
// Row numbers are FILE line numbers: the header is line 1, the first
// data row is line 2. Blank lines are skipped without shifting numbers
// (see parseCsvFile). One limitation: a quoted value spanning two file
// lines shifts every later row's reported number by one — PapaParse
// exposes no source line per row, so the number is the data-row
// position, not always the exact file line. In practice imports are
// one row per line, so the number points at the line to fix.

export type ParsedCsv =
  { ok: true; rows: { line: number; data: ParsedRow }[] } | { ok: false; message: string }

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

/** Downloadable template: header row + one example row. */
export function buildTemplateCsv(type: ImportType): string {
  const spec = COLUMN_SPECS[type]
  return Papa.unparse([spec.example], { columns: [...spec.columns] })
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/**
 * Parse CSV text into data rows. Blank lines are ignored but keep their
 * line number (the parse runs with skipEmptyLines off and blank rows are
 * filtered afterwards). The error report's extra `row` and `error`
 * columns are accepted and ignored, so a downloaded report can be
 * fixed and re-uploaded as-is (its `row` values are not used — line
 * numbers are recomputed from the file).
 */
export function parseCsvFile(text: string, type: ImportType): ParsedCsv {
  if (!text.trim()) return { ok: false, message: 'The file is empty.' }
  const spec = COLUMN_SPECS[type]
  const result = Papa.parse<ParsedRow>(text, {
    header: true,
    skipEmptyLines: false,
    dynamicTyping: false,
    transformHeader: (h) => h.trim(),
  })
  // A blank line parses as a one-field row, which PapaParse reports as
  // a "Too few fields" error — but blank lines are legal (and ignored,
  // see below), so only errors on NON-blank lines are real. Papa's
  // error.row is the 0-based data-row index, i.e. file line error.row + 1.
  const blankLines = new Set<number>()
  text.split(/\r\n|\n|\r/).forEach((line, i) => {
    if (line.trim() === '') blankLines.add(i)
  })
  const realErrors = result.errors.filter(
    (e) => !(e.code === 'TooFewFields' && blankLines.has((e.row ?? -1) + 1)),
  )
  if (realErrors.length > 0) {
    return {
      ok: false,
      message: 'We could not read this file as a spreadsheet. Save it as CSV and try again.',
    }
  }
  const headers = result.meta.fields ?? []
  if (headers.length === 0) {
    return {
      ok: false,
      message:
        'The file is missing its first row of column headings. Download the template to see the expected headings.',
    }
  }
  const missing = spec.required.filter((c) => !headers.includes(c))
  if (missing.length > 0) {
    return {
      ok: false,
      message: `Your file is missing the ${missing.join(', ')} column${missing.length > 1 ? 's' : ''}. Download the template and keep its headings exactly as they are.`,
    }
  }
  const unknown = headers.filter((h) => h !== 'row' && h !== 'error' && !spec.columns.includes(h))
  if (unknown.length > 0) {
    return {
      ok: false,
      message: `Your file has extra column${unknown.length > 1 ? 's' : ''} we do not recognise: ${unknown.join(', ')}. Remove ${unknown.length > 1 ? 'them' : 'it'} or download the template to see the expected headings.`,
    }
  }
  const rows: { line: number; data: ParsedRow }[] = []
  for (let i = 0; i < result.data.length; i++) {
    const raw = result.data[i] ?? {}
    // A row is blank when every cell is empty — skip it, but the next
    // row still keeps its true file line number (i + 2).
    if (Object.values(raw).every((v) => (v ?? '').trim() === '')) continue
    const data: ParsedRow = {}
    for (const column of spec.columns) {
      data[column] = (raw[column] ?? '').trim()
    }
    rows.push({ line: i + 2, data })
  }
  if (rows.length === 0) {
    return {
      ok: false,
      message: 'The file has headings but no rows under them. Add at least one row and try again.',
    }
  }
  if (rows.length > MAX_CSV_ROWS) {
    return {
      ok: false,
      message: `The file has ${rows.length} rows — the limit is ${MAX_CSV_ROWS} rows per import. Split it into smaller files.`,
    }
  }
  return { ok: true, rows }
}

// ---------------------------------------------------------------------------
// Shape validation (Zod, no database)
// ---------------------------------------------------------------------------

const emailSchema = z
  .email('Enter a valid email address, like name@college.edu.in.')
  .trim()
  .toLowerCase()
  .max(120)
const nameSchema = z.string().trim().min(2).max(100)
const codeSchema = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[A-Za-z0-9-]+$/, 'Use letters, digits and hyphens only.')
const phoneSchema = z
  .string()
  .trim()
  .max(20)
  .regex(/^[+0-9][0-9\s-]*$/, 'Use digits, spaces, hyphens and an optional leading +.')
  .optional()
  .or(z.literal(''))

const studentRowSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  rollNumber: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .regex(/^[A-Za-z0-9][A-Za-z0-9/-]*$/, 'Use letters, digits, hyphens and slashes only.'),
  phone: phoneSchema,
  departmentCode: codeSchema,
})

const facultyRowSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  departmentCode: codeSchema,
})

const subjectRowSchema = z.object({
  code: codeSchema,
  name: z.string().trim().min(2).max(120),
  departmentCode: codeSchema,
  termName: z.string().trim().min(1).max(100),
  credits: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' || v === undefined ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 30), {
      message: 'Credits must be a whole number from 0 to 30, or empty.',
    }),
  // Stored but never rendered in Phase 1 — any short label is fine.
  color: z.string().trim().max(20).optional().or(z.literal('')),
})

const enrolmentRowSchema = z.object({
  studentEmail: emailSchema,
  subjectCode: codeSchema,
  sectionName: z.string().trim().min(1).max(50),
  batchName: z.string().trim().max(50).optional().or(z.literal('')),
  termName: z.string().trim().min(1).max(100),
})

export const ROW_SCHEMAS = {
  STUDENTS: studentRowSchema,
  FACULTY: facultyRowSchema,
  SUBJECTS: subjectRowSchema,
  ENROLMENTS: enrolmentRowSchema,
} as const

export type ValidatedRow<T extends ImportType> = z.infer<(typeof ROW_SCHEMAS)[T]>

/** Shape-check one row. Returns the typed row, or the row's errors. */
export function validateRowShape<T extends ImportType>(
  type: T,
  line: number,
  data: ParsedRow,
): { ok: true; row: ValidatedRow<T> } | { ok: false; errors: RowError[] } {
  const parsed = ROW_SCHEMAS[type].safeParse(data)
  if (parsed.success) return { ok: true, row: parsed.data as ValidatedRow<T> }
  const errors: RowError[] = parsed.error.issues.map((issue) => ({
    row: line,
    field: issue.path[0]?.toString() ?? 'row',
    message: issue.message,
  }))
  return { ok: false, errors }
}
