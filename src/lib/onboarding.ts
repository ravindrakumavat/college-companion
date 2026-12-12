import { z } from 'zod'

// Onboarding pure helpers (Phase 5, E2). No server-only import:
// unit tests and client forms share the validation + checklist
// derivation with the server actions, so they cannot drift.

// ---------------------------------------------------------------------------
// College signup request (/request-access)
// ---------------------------------------------------------------------------

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().max(max).optional(),
  )

export const signupRequestSchema = z.object({
  collegeName: z.string().trim().min(3, 'Enter your college name.').max(120),
  city: z.string().trim().min(2, 'Enter your city.').max(80),
  state: z.string().trim().min(2, 'Enter your state.').max(80),
  contactName: z.string().trim().min(2, 'Enter your name.').max(100),
  contactEmail: z.email('Enter a valid work email.').trim().toLowerCase().max(120),
  contactPhone: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z
      .string()
      .trim()
      .max(20)
      .regex(/^[+0-9][0-9\s-]*$/, 'Use digits, spaces, hyphens and an optional leading +.')
      .optional(),
  ),
  approxStudents: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce
      .number()
      .int('Enter a whole number of students.')
      .min(1, 'Enter at least 1 student.')
      .max(200000, 'That number looks too large — check it and try again.')
      .optional(),
  ),
  message: optionalText(1000),
})

export type SignupRequestInput = z.infer<typeof signupRequestSchema>

/** Honeypot: the form carries a hidden field humans never fill.
 * A filled honeypot means a bot — the action pretends success and
 * stores nothing, so the bot learns nothing. */
export function isHoneypotTripped(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

/** Slug base for a college name: lowercase, hyphenated, ASCII.
 * "St. Mary's College, Pune!" → "st-marys-college-pune". Falls back
 * to "college" when nothing usable remains. Uniqueness is the
 * caller's job (suffix -2, -3, …). */
export function slugifyCollegeName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return slug || 'college'
}

/** First free slug: base, base-2, base-3, … against the taken set. */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`
    if (!taken.has(candidate)) return candidate
  }
}

// ---------------------------------------------------------------------------
// Guided setup checklist (/admin/setup)
// ---------------------------------------------------------------------------

export type SetupFacts = {
  /** Logo or primary colour set (branding touched). */
  brandingDone: boolean
  /** Terms accepted timestamp present in college settings. */
  termsAccepted: boolean
  departmentCount: number
  facultyCount: number
  studentCount: number
  publishedSlotCount: number
  attendanceSessionCount: number
}

export type SetupStep = {
  key: 'branding' | 'terms' | 'departments' | 'faculty' | 'students' | 'timetable' | 'attendance'
  title: string
  description: string
  href: string
  done: boolean
}

/** Checklist state derived purely from real counts — no stored
 * progress flags to drift out of sync with the data. */
export function deriveSetupChecklist(facts: SetupFacts): SetupStep[] {
  return [
    {
      key: 'branding',
      title: 'Add your college branding',
      description: 'Upload your logo or pick your college colour.',
      href: '/admin/settings',
      done: facts.brandingDone,
    },
    {
      key: 'terms',
      title: 'Accept the terms',
      description: 'Read and accept the terms of use for your college.',
      href: '/admin/setup',
      done: facts.termsAccepted,
    },
    {
      key: 'departments',
      title: 'Create your departments',
      description: 'Add departments, programmes, batches and sections.',
      href: '/admin/structure',
      done: facts.departmentCount > 0,
    },
    {
      key: 'faculty',
      title: 'Invite your faculty',
      description: 'Invite teachers so they can mark attendance and grade.',
      href: '/admin/invite',
      done: facts.facultyCount > 0,
    },
    {
      key: 'students',
      title: 'Import your students',
      description: 'Upload a CSV of students — preview first, nothing saves until you confirm.',
      href: '/admin/import',
      done: facts.studentCount > 0,
    },
    {
      key: 'timetable',
      title: 'Publish the timetable',
      description: 'Build the weekly timetable and publish it for students.',
      href: '/admin/timetable',
      done: facts.publishedSlotCount > 0,
    },
    {
      key: 'attendance',
      title: 'Mark first attendance',
      description: 'A faculty member marks attendance for one lecture.',
      href: '/faculty/attendance/new',
      done: facts.attendanceSessionCount > 0,
    },
  ]
}

export function setupProgress(steps: SetupStep[]): {
  done: number
  total: number
  complete: boolean
} {
  const done = steps.filter((s) => s.done).length
  return { done, total: steps.length, complete: done === steps.length }
}
