'use client'

import * as React from 'react'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CheckCircle2 } from 'lucide-react'

import type { NewSessionData } from '@/lib/faculty-data'
import type { AttendanceStatusValue } from '@/lib/attendance'
import { createAttendanceSession } from '@/lib/actions/faculty'
import { runAction } from '@/lib/run-action'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { AttendanceStatusPicker, STATUS_LABEL } from '@/components/shared/attendance-status-picker'
import { Button } from '@/components/ui/button'

type ReadyData = Extract<NewSessionData, { kind: 'ready' }>

function formatDay(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

// The marking sheet (F1): every enrolled student listed PRESENT by
// default; the faculty member taps exceptions and submits once. The
// submit creates the session and all records in one transaction.
export function MarkingSheetView({ data }: { data: ReadyData }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatusValue>>(() =>
    Object.fromEntries(data.roster.map((s) => [s.id, 'PRESENT' as AttendanceStatusValue])),
  )

  const counts = { present: 0, absent: 0, late: 0, excused: 0 }
  for (const s of data.roster) {
    const status = statuses[s.id] ?? 'PRESENT'
    if (status === 'PRESENT') counts.present += 1
    else if (status === 'ABSENT') counts.absent += 1
    else if (status === 'LATE') counts.late += 1
    else counts.excused += 1
  }

  const submit = () => {
    const fd = new FormData()
    if (data.slotId) fd.set('slotId', data.slotId)
    else {
      fd.set('subjectId', data.subjectId)
      fd.set('sectionId', data.sectionId)
    }
    fd.set('date', data.date)
    fd.set('startTime', data.startTime)
    fd.set(
      'records',
      JSON.stringify(
        data.roster.map((s) => ({ studentId: s.id, status: statuses[s.id] ?? 'PRESENT' })),
      ),
    )
    startTransition(async () => {
      await runAction(
        () => createAttendanceSession(fd),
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
        eyebrow="Faculty · Mark attendance"
        title={data.subjectName}
        description={`${formatDay(data.date)} · ${data.startTime}${data.endTime ? `–${data.endTime}` : ''} · Section ${data.sectionName}${data.room ? ` · Room ${data.room}` : ''} · ${data.roster.length} students`}
      />

      {data.roster.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">No students enrolled in this class yet.</p>
        </GlassCard>
      ) : (
        <>
          <GlassCard className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4 text-sm">
            <span>
              <strong>{counts.present}</strong> present
            </span>
            <span>
              <strong>{counts.absent}</strong> absent
            </span>
            <span>
              <strong>{counts.late}</strong> late
            </span>
            <span>
              <strong>{counts.excused}</strong> excused
            </span>
            <span className="text-muted-foreground ml-auto text-xs">
              Everyone starts present — tap the exceptions.
            </span>
          </GlassCard>

          <GlassCard className="overflow-hidden">
            <ul className="divide-border divide-y">
              {data.roster.map((student) => (
                <li key={student.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{student.name}</p>
                    <p className="text-muted-foreground text-xs">{student.rollNumber ?? '—'}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-muted-foreground hidden text-xs sm:inline">
                      {STATUS_LABEL[statuses[student.id] ?? 'PRESENT']}
                    </span>
                    <AttendanceStatusPicker
                      value={statuses[student.id] ?? 'PRESENT'}
                      onChange={(status) =>
                        setStatuses((prev) => ({ ...prev, [student.id]: status }))
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
          </GlassCard>

          <div className="flex justify-end">
            <Button size="lg" onClick={submit} disabled={isPending} className="gap-2">
              <CheckCircle2 className="h-4 w-4" />
              {isPending ? 'Saving…' : `Submit attendance · ${data.roster.length} students`}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
