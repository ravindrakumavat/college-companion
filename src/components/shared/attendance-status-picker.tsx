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
  PRESENT:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 ring-neutral-500',
  ABSENT:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 ring-neutral-500',
  LATE: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 ring-neutral-500',
  EXCUSED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 ring-neutral-500',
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
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  ABSENT:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  LATE: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  EXCUSED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}
