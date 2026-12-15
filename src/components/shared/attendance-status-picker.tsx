'use client'

import { cn } from '@/lib/utils'
import type { AttendanceStatusValue } from '@/lib/attendance'

// The four-way status tap on a marking sheet: one tap per student,
// PRESENT is the default so marking a full class is mostly tapping
// exceptions. Shared by the new-session sheet and the session edit
// view so the two never drift apart.

const OPTIONS: { value: AttendanceStatusValue; label: string; short: string }[] = [
  { value: 'PRESENT', label: 'Present', short: 'P' },
  { value: 'ABSENT', label: 'Absent', short: 'A' },
  { value: 'LATE', label: 'Late', short: 'L' },
  { value: 'EXCUSED', label: 'Excused', short: 'E' },
]

const activeStyle: Record<AttendanceStatusValue, string> = {
  PRESENT: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 ring-emerald-500/40',
  ABSENT: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 ring-rose-500/40',
  LATE: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 ring-amber-500/40',
  EXCUSED: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 ring-cyan-500/40',
}

export function AttendanceStatusPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: AttendanceStatusValue
  onChange: (value: AttendanceStatusValue) => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Attendance status">
      {OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          disabled={disabled}
          title={opt.label}
          aria-label={opt.label}
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold ring-1 ring-transparent transition-colors',
            value === opt.value
              ? activeStyle[opt.value]
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            disabled && 'cursor-not-allowed opacity-50 hover:bg-transparent',
          )}
        >
          {opt.short}
        </button>
      ))}
    </div>
  )
}

export const STATUS_LABEL: Record<AttendanceStatusValue, string> = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  EXCUSED: 'Excused',
}

export const STATUS_BADGE: Record<AttendanceStatusValue, string> = {
  PRESENT:
    'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300 border-emerald-200 dark:border-emerald-400/20',
  ABSENT:
    'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300 border-rose-200 dark:border-rose-400/20',
  LATE: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-400/20',
  EXCUSED:
    'bg-cyan-100 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300 border-cyan-200 dark:border-cyan-400/20',
}
