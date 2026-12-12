'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { commitImport, previewImport } from '@/lib/actions/import'
import {
  IMPORT_TYPES,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  buildErrorReportCsv,
} from '@/lib/imports/report'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/shared/glass-card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'

import type { CommitResult, ImportJobSummary, PreviewResult } from '@/lib/actions/import'
import type { ImportType } from '@prisma/client'
import type { ParsedRow, RowError } from '@/lib/imports/report'

const MAX_SHOWN_ERRORS = 50

// Download a client-generated text file. The anchor must be in the
// document when clicked (a detached anchor is ignored by some
// browsers), and the object URL must NOT be revoked synchronously:
// the download starts asynchronously, so an immediate revoke aborts
// it before any bytes are written — the error-report download
// produced no file at all until this was fixed (live check, T4).
function downloadText(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function errorReportName(fileName: string): string {
  const base = fileName.replace(/\.csv$/i, '')
  return `${base}-errors.csv`
}

export default function ImportForm({ jobs }: { jobs: ImportJobSummary[] }) {
  const router = useRouter()
  const [type, setType] = React.useState<ImportType>('STUDENTS')
  const [file, setFile] = React.useState<File | null>(null)
  const [previewing, setPreviewing] = React.useState(false)
  const [committing, setCommitting] = React.useState(false)
  const [preview, setPreview] = React.useState<PreviewResult | null>(null)
  const [result, setResult] = React.useState<CommitResult | null>(null)

  const resetForType = (next: ImportType) => {
    setType(next)
    setPreview(null)
    setResult(null)
  }

  const onPreview = async () => {
    if (!file) {
      toast.error('Choose your spreadsheet file (CSV) first.')
      return
    }
    setPreviewing(true)
    setResult(null)
    try {
      const formData = new FormData()
      formData.set('type', type)
      formData.set('file', file)
      const outcome = await previewImport(formData)
      setPreview(outcome)
      if (!outcome.ok) {
        toast.error(outcome.message)
        return
      }
      if ((outcome.validRows ?? 0) === 0) toast.error(outcome.message)
      else toast.success(outcome.message)
    } catch {
      toast.error('Something went wrong — try again.')
    } finally {
      setPreviewing(false)
    }
  }

  const onCommit = async () => {
    if (!preview?.jobId || !file) return
    setCommitting(true)
    try {
      const formData = new FormData()
      formData.set('jobId', preview.jobId)
      formData.set('file', file)
      const outcome = await commitImport(formData)
      setResult(outcome)
      if (!outcome.ok) {
        toast.error(outcome.message)
        return
      }
      toast.success(outcome.message)
      router.refresh()
    } catch {
      toast.error('Something went wrong — try again.')
    } finally {
      setCommitting(false)
    }
  }

  const downloadErrors = (
    reportType: ImportType,
    rows: { line: number; data: ParsedRow }[] | undefined,
    errors: RowError[] | undefined,
    fileName: string,
  ) => {
    if (!rows || !errors || errors.length === 0) return
    downloadText(errorReportName(fileName), buildErrorReportCsv(reportType, rows, errors))
  }

  const shownPreviewErrors = (preview?.errors ?? []).slice(0, MAX_SHOWN_ERRORS)
  const shownResultErrors = (result?.errors ?? []).slice(0, MAX_SHOWN_ERRORS)

  return (
    <div className="space-y-6">
      <GlassCard className="max-w-2xl p-6">
        <div className="space-y-4">
          <div className="grid gap-1.5">
            <Label htmlFor="import-type">What are you importing?</Label>
            <Select
              value={type}
              onValueChange={(v) => resetForType(v as ImportType)}
              items={IMPORT_TYPES}
            >
              <SelectTrigger id="import-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {IMPORT_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              <a
                className="text-primary underline underline-offset-2"
                href={`/api/admin/import/template?type=${type}`}
              >
                Download the {IMPORT_TYPES.find((t) => t.value === type)?.label.toLowerCase()}{' '}
                template
              </a>{' '}
              — headings row plus one example row. Replace the example row with your own data — the
              example values will not match your college. Spreadsheet (CSV) files only,{' '}
              {MAX_CSV_BYTES / 1024 / 1024} MB max, {MAX_CSV_ROWS} rows max.
            </p>
            <p className="text-muted-foreground text-xs">
              Import students and subjects before enrolments — enrolments fail until they exist.
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="import-file">Spreadsheet file (CSV)</Label>
            <label
              htmlFor="import-file"
              className="border-border/60 hover:border-primary/40 hover:bg-primary/[0.03] flex h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-sm transition-colors"
            >
              <span className="text-muted-foreground text-xs">
                {file ? file.name : 'Click or drop a .csv file'}
              </span>
              <Input
                id="import-file"
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => {
                  const next = e.target.files?.[0] ?? null
                  setFile(next)
                  setPreview(null)
                  setResult(null)
                }}
              />
            </label>
            <p className="text-muted-foreground text-xs">
              Students and faculty are created invite-pending — no passwords in the file. Each one
              gets an activation email and sets their own password.
            </p>
            <p className="text-muted-foreground text-xs">
              Error reports live only on this page — download one before leaving; past imports show
              counts only.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={onPreview} disabled={previewing || !file}>
              {previewing ? 'Checking rows…' : 'Preview import'}
            </Button>
            {preview?.ok && (preview.validRows ?? 0) > 0 && (
              <Button onClick={onCommit} disabled={committing} variant="outline">
                {committing
                  ? 'Importing…'
                  : `Import ${preview.validRows} valid row${preview.validRows === 1 ? '' : 's'}`}
              </Button>
            )}
          </div>
        </div>
      </GlassCard>

      {preview?.ok && (
        <GlassCard className="max-w-2xl p-6">
          <h3 className="text-base font-semibold">Preview — {preview.fileName}</h3>
          <p className="text-muted-foreground mt-1 text-sm">
            {preview.totalRows} rows · {preview.validRows} valid · {preview.errorRows} with
            problems. Nothing is saved yet.
          </p>
          {(preview.errorRows ?? 0) > 0 && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Rows with problems</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadErrors(type, preview.rows, preview.errors, preview.fileName ?? 'import')
                  }
                >
                  Download error report
                </Button>
              </div>
              <ul className="space-y-1 text-sm">
                {shownPreviewErrors.map((e, i) => (
                  <li key={i} className="text-muted-foreground">
                    Row {e.row} — <span className="text-foreground font-medium">{e.field}</span>:{' '}
                    {e.message}
                  </li>
                ))}
              </ul>
              {(preview.errorRows ?? 0) > MAX_SHOWN_ERRORS && (
                <p className="text-muted-foreground text-xs">
                  Showing {MAX_SHOWN_ERRORS} of {preview.errorRows} problems — the error report has
                  them all.
                </p>
              )}
            </div>
          )}
        </GlassCard>
      )}

      {result?.ok && (
        <GlassCard className="max-w-2xl p-6">
          <h3 className="text-base font-semibold">Import finished</h3>
          <p className="text-muted-foreground mt-1 text-sm">
            {result.successRows} row{result.successRows === 1 ? '' : 's'} imported
            {(result.errorRows ?? 0) > 0
              ? ` · ${result.errorRows} row${result.errorRows === 1 ? '' : 's'} had problems`
              : ' · no problems'}
            .
          </p>
          {(result.warnings ?? []).length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {(result.warnings ?? []).map((w, i) => (
                <li key={i} className="text-amber-600">
                  Row {w.row} — {w.message}
                </li>
              ))}
            </ul>
          )}
          {(result.errorRows ?? 0) > 0 && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Rows with problems</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadErrors(type, result.rows, result.errors, preview?.fileName ?? 'import')
                  }
                >
                  Download error report
                </Button>
              </div>
              <ul className="space-y-1 text-sm">
                {shownResultErrors.map((e, i) => (
                  <li key={i} className="text-muted-foreground">
                    Row {e.row} — <span className="text-foreground font-medium">{e.field}</span>:{' '}
                    {e.message}
                  </li>
                ))}
              </ul>
              {(result.errorRows ?? 0) > MAX_SHOWN_ERRORS && (
                <p className="text-muted-foreground text-xs">
                  Showing {MAX_SHOWN_ERRORS} of {result.errorRows} problems — the error report has
                  them all.
                </p>
              )}
            </div>
          )}
        </GlassCard>
      )}

      {jobs.length > 0 && (
        <GlassCard className="max-w-2xl p-6">
          <h3 className="text-base font-semibold">Recent imports</h3>
          <ul className="mt-3 space-y-3">
            {jobs.map((job) => (
              <li key={job.id} className="flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{job.fileName}</p>
                  <p className="text-muted-foreground text-xs">
                    {job.type.toLowerCase()} ·{' '}
                    {new Date(job.createdAt).toLocaleDateString('en-US', {
                      day: 'numeric',
                      month: 'short',
                    })}
                    {job.createdBy ? ` · by ${job.createdBy}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="secondary">{job.status.toLowerCase()}</Badge>
                  <span className="text-muted-foreground text-xs">
                    {job.successRows}/{job.totalRows} ok
                    {job.errorRows > 0 ? ` · ${job.errorRows} errors` : ''}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}
    </div>
  )
}
