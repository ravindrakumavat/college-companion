'use client'

import * as React from 'react'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  CalendarRange,
  Eye,
  EyeOff,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react'

import { runAction } from '@/lib/run-action'
import { WEEKDAY_LONG, WEEKDAY_SHORT } from '@/lib/timetable'
import type { AdminSlotView, AdminTimetableData } from '@/lib/admin-timetable'
import {
  addHoliday,
  createTimetableSlot,
  deleteTimetableSlot,
  removeHoliday,
  setTimetableSlotPublished,
  updateTimetableSlot,
} from '@/lib/actions/admin-timetable'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

// Timetable builder (Phase 2, A3). One section at a time — a section
// picker above a Mon–Sat day list — because the demo college has one
// section and a multi-section grid would hide the actions behind
// columns. Exam slots live in their own panel below; holidays are
// edited on the same page. HoD sees the same page read-only.

const TYPE_LABEL: Record<string, string> = {
  LECTURE: 'Lecture',
  LAB: 'Lab',
  TUTORIAL: 'Tutorial',
  BREAK: 'Break',
}

const TYPE_BADGE: Record<string, string> = {
  LECTURE:
    'border-neutral-300 bg-white text-neutral-900 shadow-card dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-50',
  LAB: 'border-neutral-300 bg-neutral-100 text-neutral-900 dark:border-neutral-600 dark:bg-neutral-700 dark:text-neutral-50',
  TUTORIAL:
    'border-neutral-400 border-dashed bg-neutral-50 text-neutral-900 dark:border-neutral-500 dark:bg-neutral-800 dark:text-neutral-50',
  BREAK:
    'border-neutral-300 bg-neutral-200 text-neutral-800 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-200',
}

/** Half-hour start/end options, 07:00–21:00. */
const TIME_OPTIONS: string[] = (() => {
  const out: string[] = []
  for (let h = 7; h <= 21; h++) {
    out.push(`${String(h).padStart(2, '0')}:00`)
    if (h < 21) out.push(`${String(h).padStart(2, '0')}:30`)
  }
  return out
})()

/** Weekday (0 = Monday) of a YYYY-MM-DD date, UTC wall-clock. */
function weekdayOf(date: string): number {
  return (new Date(`${date}T00:00:00.000Z`).getUTCDay() + 6) % 7
}

function formatHolidayDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

type ConfirmTarget =
  { kind: 'slot'; slot: AdminSlotView } | { kind: 'holiday'; date: string; name: string } | null

export function TimetableBuilderView({ data }: { data: AdminTimetableData }) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [sectionId, setSectionId] = useState(data.sections[0]?.id ?? '')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AdminSlotView | null>(null)
  const [confirm, setConfirm] = useState<ConfirmTarget>(null)
  const [holidayDate, setHolidayDate] = useState('')
  const [holidayName, setHolidayName] = useState('')

  const section = data.sections.find((s) => s.id === sectionId) ?? data.sections[0]
  const slots = useMemo(
    () => data.slots.filter((s) => s.sectionId === (section?.id ?? '')),
    [data.slots, section],
  )
  const exams = useMemo(() => slots.filter((s) => s.isExam), [slots])
  const grouped = useMemo(() => {
    const map: AdminSlotView[][] = [[], [], [], [], [], []]
    for (const s of slots) map[s.dayOfWeek]?.push(s)
    for (const day of map) day.sort((a, b) => (a.startTime < b.startTime ? -1 : 1))
    return map
  }, [slots])
  const holidaysByDay = useMemo(() => {
    const map: { date: string; name: string }[][] = [[], [], [], [], [], []]
    for (const h of data.holidays) map[weekdayOf(h.date)]?.push(h)
    return map
  }, [data.holidays])

  const refresh = () => router.refresh()

  const togglePublished = (slot: AdminSlotView) => {
    const fd = new FormData()
    fd.set('slotId', slot.id)
    fd.set('published', String(!slot.published))
    startTransition(async () => {
      await runAction(
        () => setTimetableSlotPublished(fd),
        (res) => {
          toast.success(res.message)
          refresh()
        },
      )
    })
  }

  const confirmDelete = () => {
    if (!confirm) return
    const fd = new FormData()
    if (confirm.kind === 'slot') {
      fd.set('slotId', confirm.slot.id)
      startTransition(async () => {
        await runAction(
          () => deleteTimetableSlot(fd),
          (res) => {
            toast.success(res.message)
            refresh()
          },
        )
      })
    } else {
      fd.set('date', confirm.date)
      startTransition(async () => {
        await runAction(
          () => removeHoliday(fd),
          (res) => {
            toast.success(res.message)
            refresh()
          },
        )
      })
    }
    setConfirm(null)
  }

  const submitHoliday = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await runAction(
        () => addHoliday(fd),
        (res) => {
          toast.success(res.message)
          setHolidayDate('')
          setHolidayName('')
          refresh()
        },
      )
    })
  }

  const openNew = () => {
    setEditing(null)
    setFormOpen(true)
  }
  const openEdit = (slot: AdminSlotView) => {
    setEditing(slot)
    setFormOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin · Timetable"
        title="Timetable builder"
        description={`Build the weekly timetable for ${data.termName}. A clash with the same section, teacher or room is refused — back-to-back slots are fine. Unpublished slots disappear from students' timetables.`}
        actions={
          data.canWrite ? (
            <Button size="sm" onClick={openNew} disabled={!section}>
              <Plus className="h-3.5 w-3.5" /> New slot
            </Button>
          ) : null
        }
      />

      {!data.canWrite ? (
        <p className="text-muted-foreground text-sm">
          You are viewing your department&apos;s timetable read-only.
        </p>
      ) : null}

      {data.sections.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm">No sections yet — create one in Structure first.</p>
        </GlassCard>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="section-picker" className="text-sm font-medium">
              Section
            </Label>
            <Select
              value={section?.id ?? ''}
              onValueChange={(v) => setSectionId(v ?? '')}
              items={data.sections.map((s) => ({
                value: s.id,
                label: `Section ${s.name} · ${s.batchName} · ${s.departmentCode}`,
              }))}
            >
              <SelectTrigger id="section-picker" className="w-64">
                <SelectValue placeholder="Pick a section" />
              </SelectTrigger>
              <SelectContent>
                {data.sections.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    Section {s.name} · {s.batchName} · {s.departmentCode}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              {slots.length} slot{slots.length === 1 ? '' : 's'} this term
            </p>
          </div>

          {/* Week grid — one day list per weekday. */}
          <div className="grid gap-4 lg:grid-cols-2">
            {WEEKDAY_LONG.map((dayName, dayIndex) => (
              <GlassCard key={dayName} className="overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                  <p className="text-sm font-semibold">{dayName}</p>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {holidaysByDay[dayIndex]?.map((h) => (
                      <span
                        key={h.date}
                        className="rounded-full border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                        title={`${h.name} — no classes on ${formatHolidayDate(h.date)}`}
                      >
                        No classes {formatHolidayDate(h.date)}
                      </span>
                    ))}
                  </div>
                </div>
                {grouped[dayIndex]?.length === 0 ? (
                  <p className="text-muted-foreground px-4 py-3 text-sm">No classes.</p>
                ) : (
                  <ul className="divide-y">
                    {grouped[dayIndex]?.map((s) => (
                      <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                        <div className="text-muted-foreground w-16 shrink-0 font-mono text-xs leading-tight">
                          <p>{s.startTime}</p>
                          <p>{s.endTime}</p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-semibold">
                              {s.subjectName ?? s.title ?? '—'}
                            </p>
                            {s.subjectCode ? (
                              <span className="text-muted-foreground text-xs">{s.subjectCode}</span>
                            ) : null}
                            <Badge
                              variant="outline"
                              className={cn('text-[10px]', TYPE_BADGE[s.type] ?? '')}
                            >
                              {TYPE_LABEL[s.type] ?? s.type}
                            </Badge>
                            {s.isExam ? (
                              <Badge variant="outline" className="text-[10px]">
                                Exam
                              </Badge>
                            ) : null}
                            {!s.published ? (
                              <Badge
                                variant="outline"
                                className="border-neutral-300 bg-neutral-100 text-[10px] font-semibold text-neutral-700 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                              >
                                Unpublished
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-3 w-3" /> {s.facultyName ?? 'No faculty'}
                            </span>
                            {s.room ? (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3" /> Room {s.room}
                              </span>
                            ) : null}
                          </p>
                        </div>
                        {data.canWrite ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              title={s.published ? 'Unpublish slot' : 'Publish slot'}
                              onClick={() => togglePublished(s)}
                            >
                              {s.published ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Edit slot"
                              onClick={() => openEdit(s)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Delete slot"
                              onClick={() => setConfirm({ kind: 'slot', slot: s })}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </GlassCard>
            ))}
          </div>

          {/* Exam schedule + holidays */}
          <div className="grid gap-4 lg:grid-cols-2">
            <GlassCard className="p-5">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Exam schedule
              </p>
              <h2 className="mt-1 flex items-center gap-2 text-base font-semibold">
                <GraduationCap className="h-4 w-4" /> This term
              </h2>
              {exams.length === 0 ? (
                <p className="text-muted-foreground mt-3 text-sm">
                  No exams scheduled for this section yet — mark a slot as an exam when you create
                  it.
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5 text-sm">
                  {exams.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{e.subjectName ?? e.title ?? 'Exam'}</p>
                        <p className="text-muted-foreground text-xs">
                          {WEEKDAY_LONG[e.dayOfWeek]} ·{' '}
                          {e.room ? `Room ${e.room}` : 'Room to be announced'}
                        </p>
                      </div>
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                        {e.startTime} – {e.endTime}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </GlassCard>

            <GlassCard className="p-5">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Holidays
              </p>
              <h2 className="mt-1 flex items-center gap-2 text-base font-semibold">
                <CalendarRange className="h-4 w-4" /> No classes on these days
              </h2>
              {data.holidays.length === 0 ? (
                <p className="text-muted-foreground mt-3 text-sm">
                  No holidays configured for this college yet.
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5 text-sm">
                  {data.holidays.map((h) => (
                    <li key={h.date} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{h.name}</p>
                        <p className="text-muted-foreground text-xs tabular-nums">
                          {WEEKDAY_LONG[weekdayOf(h.date)]} · {formatHolidayDate(h.date)}
                        </p>
                      </div>
                      {data.canWrite ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Remove holiday"
                          onClick={() =>
                            setConfirm({ kind: 'holiday', date: h.date, name: h.name })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {data.canWrite ? (
                <form
                  onSubmit={submitHoliday}
                  className="mt-4 flex flex-wrap items-end gap-2 border-t pt-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="holiday-date" className="text-xs">
                      Date
                    </Label>
                    <Input
                      id="holiday-date"
                      name="date"
                      type="date"
                      required
                      value={holidayDate}
                      onChange={(e) => setHolidayDate(e.target.value)}
                      className="w-40"
                    />
                  </div>
                  <div className="min-w-40 flex-1 space-y-1.5">
                    <Label htmlFor="holiday-name" className="text-xs">
                      Name
                    </Label>
                    <Input
                      id="holiday-name"
                      name="name"
                      required
                      maxLength={120}
                      placeholder="e.g. Diwali"
                      value={holidayName}
                      onChange={(e) => setHolidayName(e.target.value)}
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={!holidayDate || !holidayName.trim()}>
                    Add holiday
                  </Button>
                </form>
              ) : (
                <p className="text-muted-foreground mt-4 text-xs">
                  Classes do not run on these dates — the calendar export skips them.
                </p>
              )}
            </GlassCard>
          </div>
        </>
      )}

      <SlotFormDialog
        key={editing?.id ?? 'new'}
        open={formOpen}
        onOpenChange={setFormOpen}
        slot={editing}
        data={data}
        defaultSectionId={section?.id ?? ''}
        onSaved={refresh}
      />

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
        title={
          confirm?.kind === 'slot'
            ? `Delete this slot?`
            : confirm?.kind === 'holiday'
              ? `Remove ${confirm.name}?`
              : 'Confirm'
        }
        description={
          confirm?.kind === 'slot'
            ? `${confirm.slot.subjectName ?? confirm.slot.title ?? 'This slot'} · ${WEEKDAY_SHORT[confirm.slot.dayOfWeek]} ${confirm.slot.startTime}–${confirm.slot.endTime}. Held sessions are not affected.`
            : confirm?.kind === 'holiday'
              ? `Classes will run again on ${formatHolidayDate(confirm.date)}.`
              : undefined
        }
        confirmLabel="Delete"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Slot form dialog — one form for create and edit.
// ---------------------------------------------------------------------------

function SlotFormDialog({
  open,
  onOpenChange,
  slot,
  data,
  defaultSectionId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  slot: AdminSlotView | null
  data: AdminTimetableData
  defaultSectionId: string
  onSaved: () => void
}) {
  const [isPending, startTransition] = useTransition()
  const [dayOfWeek, setDayOfWeek] = useState(String(slot?.dayOfWeek ?? 0))
  const [startTime, setStartTime] = useState(slot?.startTime ?? '09:00')
  const [endTime, setEndTime] = useState(slot?.endTime ?? '10:00')
  const [sectionId, setSectionId] = useState(slot?.sectionId ?? defaultSectionId)
  const [subjectId, setSubjectId] = useState(slot?.subjectId ?? '')
  const [facultyId, setFacultyId] = useState(slot?.facultyId ?? '')
  const [room, setRoom] = useState(slot?.room ?? '')
  const [type, setType] = useState(slot?.type ?? 'LECTURE')
  const [isExam, setIsExam] = useState(slot?.isExam ?? false)
  const [title, setTitle] = useState(slot?.title ?? '')

  const hasSubject = subjectId !== ''
  const canSubmit = sectionId !== '' && startTime < endTime && (hasSubject || title.trim() !== '')

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData()
    if (slot) fd.set('slotId', slot.id)
    fd.set('dayOfWeek', dayOfWeek)
    fd.set('startTime', startTime)
    fd.set('endTime', endTime)
    fd.set('sectionId', sectionId)
    fd.set('subjectId', subjectId)
    fd.set('facultyId', facultyId)
    fd.set('room', room)
    fd.set('type', type)
    if (isExam) fd.set('isExam', 'on')
    fd.set('title', title)
    startTransition(async () => {
      await runAction(
        () => (slot ? updateTimetableSlot(fd) : createTimetableSlot(fd)),
        (res) => {
          toast.success(res.message)
          onOpenChange(false)
          onSaved()
        },
      )
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{slot ? 'Edit slot' : 'New slot'}</DialogTitle>
          <DialogDescription>
            {slot
              ? 'A clash with the same section, teacher or room is refused.'
              : 'Saved as published — students see it right away. Unpublish it later to cancel the lecture.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="slot-day">Day</Label>
              <Select
                value={dayOfWeek}
                onValueChange={(v) => setDayOfWeek(v ?? '0')}
                items={WEEKDAY_LONG.map((_, i) => ({
                  value: String(i),
                  label: WEEKDAY_SHORT[i],
                }))}
              >
                <SelectTrigger id="slot-day">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WEEKDAY_LONG.map((d, i) => (
                    <SelectItem key={d} value={String(i)}>
                      {WEEKDAY_SHORT[i]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="slot-start">Start</Label>
              <Select value={startTime} onValueChange={(v) => setStartTime(v ?? '09:00')}>
                <SelectTrigger id="slot-start">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIME_OPTIONS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="slot-end">End</Label>
              <Select value={endTime} onValueChange={(v) => setEndTime(v ?? '10:00')}>
                <SelectTrigger id="slot-end">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIME_OPTIONS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="slot-section">Section</Label>
              <Select
                value={sectionId}
                onValueChange={(v) => setSectionId(v ?? '')}
                items={data.sections.map((s) => ({
                  value: s.id,
                  label: `Section ${s.name} · ${s.batchName} · ${s.departmentCode}`,
                }))}
              >
                <SelectTrigger id="slot-section">
                  <SelectValue placeholder="Pick a section" />
                </SelectTrigger>
                <SelectContent>
                  {data.sections.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      Section {s.name} · {s.batchName} · {s.departmentCode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="slot-type">Type</Label>
              <Select
                value={type}
                onValueChange={(v) => setType(v ?? 'LECTURE')}
                items={TYPE_LABEL}
              >
                <SelectTrigger id="slot-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TYPE_LABEL).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="slot-subject">Subject</Label>
            {/* Radix forbids an empty-string Select value, so "none"
             * is the sentinel NONE_SUBJECT, mapped back to '' below. */}
            <Select
              value={subjectId === '' ? 'NONE_SUBJECT' : subjectId}
              onValueChange={(v) => setSubjectId(v === 'NONE_SUBJECT' || v === null ? '' : v)}
              items={[
                { value: 'NONE_SUBJECT', label: 'No subject — titled slot' },
                ...data.subjects.map((s) => ({
                  value: s.id,
                  label: `${s.name} (${s.code})`,
                })),
              ]}
            >
              <SelectTrigger id="slot-subject">
                <SelectValue placeholder="Pick a subject" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE_SUBJECT">No subject — titled slot</SelectItem>
                {data.subjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!hasSubject ? (
            <div className="space-y-1.5">
              <Label htmlFor="slot-title">Title</Label>
              <Input
                id="slot-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="e.g. Mentoring Hour"
              />
              <p className="text-muted-foreground text-xs">
                A slot without a subject needs a title.
              </p>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="slot-faculty">Faculty</Label>
              {/* Radix forbids an empty-string Select value, so "auto"
               * is the sentinel AUTO_FACULTY, mapped back to '' below. */}
              <Select
                value={facultyId === '' ? 'AUTO_FACULTY' : facultyId}
                onValueChange={(v) => setFacultyId(v === 'AUTO_FACULTY' || v === null ? '' : v)}
                items={[
                  { value: 'AUTO_FACULTY', label: 'Auto — assigned teacher' },
                  ...data.faculty.map((f) => ({ value: f.id, label: f.name })),
                ]}
              >
                <SelectTrigger id="slot-faculty">
                  <SelectValue placeholder="Assigned teacher" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AUTO_FACULTY">Auto — assigned teacher</SelectItem>
                  {data.faculty.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground text-xs">
                Empty means the subject&apos;s assigned teacher. Picking someone new assigns them to
                this class.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="slot-room">Room</Label>
              <Input
                id="slot-room"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                maxLength={40}
                placeholder="e.g. 301"
                list="timetable-rooms"
              />
              <datalist id="timetable-rooms">
                {data.rooms.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Switch id="slot-exam" checked={isExam} onCheckedChange={setIsExam} />
            <Label htmlFor="slot-exam">Exam slot</Label>
            <span className="text-muted-foreground text-xs">
              Shows in the exam schedule as well as the week list.
            </span>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !canSubmit}>
              {isPending ? 'Saving…' : slot ? 'Save changes' : 'Create slot'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
