'use client'

import * as React from 'react'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Lock, Trash2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { FacultySessionData } from '@/lib/faculty-data'
import type { AttendanceStatusValue } from '@/lib/attendance'
import { deleteAttendanceSession, editAttendanceRecords } from '@/lib/actions/faculty'
import { runAction } from '@/lib/run-action'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import {
  AttendanceStatusPicker,
  STATUS_BADGE,
  STATUS_LABEL,
} from '@/components/shared/attendance-status-picker'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'

// Wall-clock formatting from the ISO string itself — heldAt is a
// wall-clock UTC timestamp, so converting it to the browser's local
// zone would show the wrong lecture time.
function formatDay(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

function formatWhen(iso: string): string {
  // Same wall-clock rule as formatDay: slice the date/time parts out
  // of the ISO string instead of converting zones, so the window end
  // shows as stored (UTC wall clock), not shifted to local time.
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  return `${date}, ${iso.slice(11, 16)}`
}

// One marked session: the records, the counts, and — inside the edit
// window, for the faculty member who marked it — per-record edits
// with a mandatory reason, plus soft-delete. Anyone else (HoD viewing
// another faculty member's session, or after the window / lock) sees
// the sheet read-only.
export function SessionDetailView({ data }: { data: FacultySessionData }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [edits, setEdits] = useState<
    Record<string, { status: AttendanceStatusValue; reason: string }>
  >({})
  const [deleteOpen, setDeleteOpen] = useState(false)

  const changedIds = Object.keys(edits)
  const allReasonsOk = changedIds.every((id) => (edits[id]?.reason.trim().length ?? 0) >= 3)

  const setStatus = (recordId: string, status: AttendanceStatusValue) => {
    const original = data.records.find((r) => r.id === recordId)
    if (!original) return
    setEdits((prev) => {
      const next = { ...prev }
      if (status === original.status) {
        delete next[recordId]
      } else {
        next[recordId] = { status, reason: next[recordId]?.reason ?? '' }
      }
      return next
    })
  }

  const setReason = (recordId: string, reason: string) =>
    setEdits((prev) => ({
      ...prev,
      [recordId]: { ...prev[recordId], status: prev[recordId].status, reason },
    }))

  const saveEdits = () => {
    const fd = new FormData()
    fd.set(
      'edits',
      JSON.stringify(
        changedIds.map((id) => ({
          recordId: id,
          status: edits[id].status,
          reason: edits[id].reason,
        })),
      ),
    )
    startTransition(async () => {
      await runAction(
        () => editAttendanceRecords(fd),
        (res) => {
          toast.success(res.message)
          setEdits({})
          router.refresh()
        },
      )
    })
  }

  const confirmDelete = () => {
    const fd = new FormData()
    fd.set('sessionId', data.sessionId)
    startTransition(async () => {
      await runAction(
        () => deleteAttendanceSession(fd),
        (res) => {
          toast.success(res.message)
          router.push('/faculty/attendance')
        },
      )
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty · Attendance"
        title={data.subjectName}
        description={`${formatDay(data.heldAt)} · ${data.startTime} · Section ${data.sectionName} · Marked by ${data.markedByName ?? '—'}`}
        actions={
          data.canDelete ? (
            <Button
              size="sm"
              variant="destructive"
              className="gap-1.5"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete session
            </Button>
          ) : null
        }
      />

      <GlassCard className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4 text-sm">
        <span>
          <strong>{data.counts.present}</strong> present
        </span>
        <span>
          <strong>{data.counts.absent}</strong> absent
        </span>
        <span>
          <strong>{data.counts.late}</strong> late
        </span>
        <span>
          <strong>{data.counts.excused}</strong> excused
        </span>
        <span className="ml-auto">
          {data.isLocked ? (
            <Badge variant="outline" className="bg-muted text-muted-foreground border-border">
              Locked
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
            >
              Marked
            </Badge>
          )}
        </span>
      </GlassCard>

      {!data.canEdit ? (
        <GlassCard className="flex items-start gap-3 p-4">
          <Lock className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-sm leading-relaxed">
            {data.isLocked
              ? 'This session is locked — attendance can no longer be changed. Disputes are resolved from the audit log.'
              : !data.isOwn
                ? `Marked by ${data.markedByName ?? 'another faculty member'} — you can view this session but not edit it.`
                : `The edit window for this session has closed (it ended ${formatWhen(data.editWindowEndsAt)}). Changes after that point are not possible.`}
          </p>
        </GlassCard>
      ) : (
        <GlassCard className="p-4">
          <p className="text-sm leading-relaxed">
            You can change a record until {formatWhen(data.editWindowEndsAt)}. Every change needs a
            reason, and the previous value is kept in the audit log.
          </p>
        </GlassCard>
      )}

      <GlassCard className="overflow-hidden">
        <ul className="divide-border divide-y">
          {data.records.map((record) => {
            const edit = edits[record.id]
            const current = edit?.status ?? record.status
            return (
              <li key={record.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{record.studentName}</p>
                    <p className="text-muted-foreground text-xs">{record.rollNumber ?? '—'}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {data.canEdit ? (
                      <>
                        <span
                          className={cn(
                            'hidden text-xs sm:inline',
                            edit
                              ? 'text-neutral-600 dark:text-neutral-400'
                              : 'text-muted-foreground',
                          )}
                        >
                          {edit ? 'Changed' : STATUS_LABEL[record.status]}
                        </span>
                        <AttendanceStatusPicker
                          value={current}
                          onChange={(status) => setStatus(record.id, status)}
                        />
                      </>
                    ) : (
                      <Badge variant="outline" className={cn(STATUS_BADGE[record.status])}>
                        {STATUS_LABEL[record.status]}
                      </Badge>
                    )}
                  </div>
                </div>
                {edit ? (
                  <div className="mt-2 pl-0 sm:pl-0">
                    <Input
                      placeholder="Reason for the change (required, at least 3 characters)"
                      value={edit.reason}
                      onChange={(e) => setReason(record.id, e.target.value)}
                      aria-label={`Reason for changing ${record.studentName}`}
                    />
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      </GlassCard>

      {data.canEdit && changedIds.length > 0 ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-muted-foreground text-sm">
            {changedIds.length} change{changedIds.length === 1 ? '' : 's'} — each needs a reason.
          </p>
          <Button onClick={saveEdits} disabled={isPending || !allReasonsOk}>
            {isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this session?"
        description={`This soft-deletes the session for ${data.subjectName} on ${formatDay(data.heldAt)} and all ${data.records.length} records with it. Attendance is never hard-deleted — the deletion is recorded in the audit log.`}
        confirmLabel="Delete session"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  )
}
