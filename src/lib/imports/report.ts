import Papa from 'papaparse'

import type { ImportType } from '@prisma/client'

// Shared by server and client: the column spec per import type and the
// error-report builder. This module has NO 'server-only' import — the
// import page builds the error-report download in the browser from the
// preview/commit result, so it must be importable from a client
// component. PapaParse runs in the browser as well as on the server.
//
// One column spec per import type. Columns are derived from the Prisma
// schema + prisma/seed.ts — every column maps to a field the schema can
// store. Nothing is invented: a college cannot import structure that
// does not exist yet (departments, terms, sections, batches) — those
// rows must already exist, and the import resolves them by code/name.
// Creating structure is Phase 2 admin work, not import work.

export type ColumnSpec = {
  columns: readonly string[]
  required: readonly string[]
  example: Record<string, string>
}

// Import limits + the import-type list live here, not in csv.ts, so
// the client-side import form can use them too (csv.ts is
// 'server-only'). One source: the form copy, the file checks and the
// template route all derive from these values instead of hardcoding
// "5 MB" or their own type list.
export const MAX_CSV_BYTES = 5 * 1024 * 1024
export const MAX_CSV_ROWS = 1000

export const IMPORT_TYPES: { value: ImportType; label: string }[] = [
  { value: 'STUDENTS', label: 'Students' },
  { value: 'FACULTY', label: 'Faculty' },
  { value: 'SUBJECTS', label: 'Subjects' },
  { value: 'ENROLMENTS', label: 'Enrolments' },
]

export const COLUMN_SPECS: Record<ImportType, ColumnSpec> = {
  STUDENTS: {
    columns: ['name', 'email', 'rollNumber', 'phone', 'departmentCode'],
    required: ['name', 'email', 'rollNumber', 'departmentCode'],
    // Generic placeholders, not demo-college data: the example values
    // in a template will not match any real college, so the admin must
    // replace the example row with their own data (the import page
    // says so). Never put a real college's codes or emails here.
    example: {
      name: 'Priya Sharma',
      email: 'priya.sharma@example.edu',
      rollNumber: 'ROLL001',
      phone: '+91 98765 43210',
      departmentCode: 'DEPT',
    },
  },
  FACULTY: {
    columns: ['name', 'email', 'phone', 'departmentCode'],
    required: ['name', 'email', 'departmentCode'],
    example: {
      name: 'Dr. Ananya Iyer',
      email: 'ananya.iyer@example.edu',
      phone: '',
      departmentCode: 'DEPT',
    },
  },
  SUBJECTS: {
    columns: ['code', 'name', 'departmentCode', 'termName', 'credits', 'color'],
    required: ['code', 'name', 'departmentCode', 'termName'],
    example: {
      code: 'SUB101',
      name: 'Example Subject',
      departmentCode: 'DEPT',
      termName: 'Term 1',
      credits: '4',
      color: '',
    },
  },
  ENROLMENTS: {
    columns: ['studentEmail', 'subjectCode', 'sectionName', 'batchName', 'termName'],
    required: ['studentEmail', 'subjectCode', 'sectionName', 'termName'],
    example: {
      studentEmail: 'priya.sharma@example.edu',
      subjectCode: 'SUB101',
      sectionName: 'A',
      batchName: '2024-2028',
      termName: 'Term 1',
    },
  },
}

export type RowError = { row: number; field: string; message: string }
export type ParsedRow = Record<string, string>

/**
 * Build the downloadable error report: one line per failed row, with the
 * row number, the row's original values and the error message — so the
 * admin can fix the file and re-upload it.
 *
 * Round-trip: the report adds two extra columns, `row` and `error`,
 * which the parser accepts and ignores (see parseCsvFile), so the
 * downloaded report can be fixed in place and uploaded again as-is.
 * The `row` values are ignored on re-upload — line numbers are
 * recomputed from the file.
 */
export function buildErrorReportCsv(
  type: ImportType,
  rows: { line: number; data: ParsedRow }[],
  errors: RowError[],
): string {
  const spec = COLUMN_SPECS[type]
  const byLine = new Map<number, string[]>()
  for (const error of errors) {
    const list = byLine.get(error.row) ?? []
    list.push(`${error.field}: ${error.message}`)
    byLine.set(error.row, list)
  }
  const reportRows = rows
    .filter((r) => byLine.has(r.line))
    .map((r) => {
      const out: Record<string, string> = { row: String(r.line) }
      for (const column of spec.columns) out[column] = r.data[column] ?? ''
      out.error = (byLine.get(r.line) ?? []).join('; ')
      return out
    })
  return Papa.unparse(reportRows, { columns: ['row', ...spec.columns, 'error'] })
}
