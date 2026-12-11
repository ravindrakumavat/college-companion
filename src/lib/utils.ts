import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** "Aarav Mehta" → "AM". Shared by the shell card and the profile page. */
export function initialsOf(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

/** 1234 → "1.2 KB". Pure and client-safe — it lives here (not in
 * student-data.ts) so client views can use it without pulling the
 * server-only data layer into the browser bundle. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Format a UTC wall-clock ISO timestamp as a date, without converting
 * zones. Dates in this app are stored as UTC wall clock (due dates,
 * heldAt, submittedAt are all read off the ISO string), so
 * `new Date(iso)` would shift them into the browser's local zone and
 * a 23:59 due date would show as the next day in IST. Slice the date
 * part out of the ISO string and format that instead — the same rule
 * F1's session detail view uses.
 */
export function formatWallClockDate(
  iso: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', options)
}
