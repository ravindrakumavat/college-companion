import { describe, expect, it } from 'vitest'

import {
  deriveSetupChecklist,
  isHoneypotTripped,
  setupProgress,
  signupRequestSchema,
  slugifyCollegeName,
  uniqueSlug,
  type SetupFacts,
} from '@/lib/onboarding'
import { searchHelpGuides } from '@/lib/help-content'

const emptyFacts: SetupFacts = {
  brandingDone: false,
  termsAccepted: false,
  departmentCount: 0,
  facultyCount: 0,
  studentCount: 0,
  publishedSlotCount: 0,
  attendanceSessionCount: 0,
}

describe('deriveSetupChecklist', () => {
  it('starts with nothing done for a brand-new college', () => {
    const steps = deriveSetupChecklist(emptyFacts)
    expect(steps).toHaveLength(7)
    expect(steps.every((s) => !s.done)).toBe(true)
    expect(setupProgress(steps)).toEqual({ done: 0, total: 7, complete: false })
  })

  it('ticks steps from real counts only', () => {
    const steps = deriveSetupChecklist({
      ...emptyFacts,
      brandingDone: true,
      departmentCount: 2,
      studentCount: 120,
    })
    const done = steps.filter((s) => s.done).map((s) => s.key)
    expect(done).toEqual(['branding', 'departments', 'students'])
    expect(setupProgress(steps).done).toBe(3)
  })

  it('completes only when every fact is present, incl. terms + first attendance', () => {
    const steps = deriveSetupChecklist({
      brandingDone: true,
      termsAccepted: true,
      departmentCount: 1,
      facultyCount: 3,
      studentCount: 40,
      publishedSlotCount: 12,
      attendanceSessionCount: 1,
    })
    expect(setupProgress(steps)).toEqual({ done: 7, total: 7, complete: true })
    // Terms alone missing keeps it incomplete.
    const noTerms = deriveSetupChecklist({
      brandingDone: true,
      termsAccepted: false,
      departmentCount: 1,
      facultyCount: 3,
      studentCount: 40,
      publishedSlotCount: 12,
      attendanceSessionCount: 1,
    })
    expect(setupProgress(noTerms).complete).toBe(false)
  })

  it('every step links somewhere real', () => {
    for (const step of deriveSetupChecklist(emptyFacts)) {
      expect(step.href.startsWith('/')).toBe(true)
    }
  })
})

describe('signupRequestSchema', () => {
  const valid = {
    collegeName: 'Example Institute of Technology',
    city: 'Pune',
    state: 'Maharashtra',
    contactName: 'Demo Contact',
    contactEmail: 'Principal@Example.edu.in',
    contactPhone: '+91 98220 00000',
    approxStudents: '2400',
    message: 'Interested in the pilot.',
  }

  it('accepts a complete request and normalises email + students', () => {
    const parsed = signupRequestSchema.safeParse(valid)
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.contactEmail).toBe('principal@example.edu.in')
      expect(parsed.data.approxStudents).toBe(2400)
    }
  })

  it('treats empty optional fields as absent', () => {
    const parsed = signupRequestSchema.safeParse({
      ...valid,
      contactPhone: '',
      approxStudents: '',
      message: '   ',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.contactPhone).toBeUndefined()
      expect(parsed.data.approxStudents).toBeUndefined()
      expect(parsed.data.message).toBeUndefined()
    }
  })

  it('rejects bad email, tiny college name and absurd student counts', () => {
    expect(signupRequestSchema.safeParse({ ...valid, contactEmail: 'not-an-email' }).success).toBe(
      false,
    )
    expect(signupRequestSchema.safeParse({ ...valid, collegeName: 'AB' }).success).toBe(false)
    expect(signupRequestSchema.safeParse({ ...valid, approxStudents: '999999999' }).success).toBe(
      false,
    )
    expect(signupRequestSchema.safeParse({ ...valid, approxStudents: '12.5' }).success).toBe(false)
    expect(signupRequestSchema.safeParse({ ...valid, contactPhone: 'call me!' }).success).toBe(
      false,
    )
  })
})

describe('honeypot + slug', () => {
  it('trips only on a filled honeypot', () => {
    expect(isHoneypotTripped('https://spam.example')).toBe(true)
    expect(isHoneypotTripped('')).toBe(false)
    expect(isHoneypotTripped('   ')).toBe(false)
    expect(isHoneypotTripped(null)).toBe(false)
    expect(isHoneypotTripped(undefined)).toBe(false)
  })

  it('slugifies college names', () => {
    expect(slugifyCollegeName("St. Mary's College, Pune!")).toBe('st-marys-college-pune')
    expect(slugifyCollegeName('  Vivekanand   Institute  ')).toBe('vivekanand-institute')
    expect(slugifyCollegeName('!!!')).toBe('college')
  })

  it('suffixes until unique', () => {
    expect(uniqueSlug('demo', new Set())).toBe('demo')
    expect(uniqueSlug('demo', new Set(['demo']))).toBe('demo-2')
    expect(uniqueSlug('demo', new Set(['demo', 'demo-2']))).toBe('demo-3')
  })
})

describe('searchHelpGuides', () => {
  it('returns everything for an empty search', () => {
    expect(searchHelpGuides('').length).toBeGreaterThan(10)
    expect(searchHelpGuides('   ').length).toBe(searchHelpGuides('').length)
  })

  it('matches all words across title, summary and steps', () => {
    const attendance = searchHelpGuides('mark attendance')
    expect(attendance.some((g) => g.id === 'faculty-mark-attendance')).toBe(true)
    const billing = searchHelpGuides('invoice gst')
    expect(billing.some((g) => g.id === 'admin-billing')).toBe(true)
    expect(searchHelpGuides('zzzznotathing')).toEqual([])
  })
})
