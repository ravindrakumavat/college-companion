import { describe, expect, it } from 'vitest'

import {
  DEFAULT_BRANDING,
  accentCssVars,
  contrastForeground,
  contrastRatio,
  isValidEmailFrom,
  isValidHexColor,
  poweredByVisible,
  productNameOf,
  resolveEmailFrom,
  tenantSlugFromHost,
  type CollegeBranding,
} from '@/lib/branding'
import { parseCollegeSettings } from '@/lib/college-settings'
import { planHasFeature } from '@/lib/plans'
import { smallTalkKind, smallTalkReply } from '@/lib/ai/small-talk'
import { countsTowardAiCap } from '@/lib/ai/caps'

// Phase 5 E3: white-labelling primitives + companion small talk.

const branding = (over: Partial<CollegeBranding> = {}): CollegeBranding => ({
  ...DEFAULT_BRANDING,
  ...over,
})

describe('accent colour', () => {
  it('validates hex colours strictly', () => {
    expect(isValidHexColor('#1D4ED8')).toBe(true)
    expect(isValidHexColor('#fff')).toBe(false)
    expect(isValidHexColor('red')).toBe(false)
    expect(isValidHexColor('#1D4ED8; background:url(x)')).toBe(false)
    expect(isValidHexColor(null)).toBe(false)
    expect(isValidHexColor(undefined)).toBe(false)
  })

  it('derives a contrast-safe foreground', () => {
    // Dark blue brand → white text; pale yellow → near-black text.
    expect(contrastForeground('#1d4ed8')).toBe('#ffffff')
    expect(contrastForeground('#fde047')).toBe('#111827')
    expect(contrastForeground('#ffffff')).toBe('#111827')
    expect(contrastForeground('#000000')).toBe('#ffffff')
    for (const hex of ['#1d4ed8', '#fde047', '#16a34a', '#dc2626', '#7c3aed', '#f97316']) {
      expect(contrastRatio(hex, contrastForeground(hex))).toBeGreaterThanOrEqual(3)
    }
  })

  it('builds shell CSS vars only for valid colours', () => {
    expect(accentCssVars(null)).toBeUndefined()
    expect(accentCssVars('not-a-colour')).toBeUndefined()
    const vars = accentCssVars('#1D4ED8')
    expect(vars?.['--primary']).toBe('#1d4ed8')
    expect(vars?.['--primary-foreground']).toBe('#ffffff')
    expect(vars?.['--sidebar-primary']).toBe('#1d4ed8')
    expect(vars?.['--ring']).toBe('#1d4ed8')
  })
})

describe('powered-by gate (white-label is Pro)', () => {
  it('white-label is a Pro-only feature', () => {
    expect(planHasFeature('CORE', 'white-label')).toBe(false)
    expect(planHasFeature('PLUS', 'white-label')).toBe(false)
    expect(planHasFeature('PRO', 'white-label')).toBe(true)
  })

  it('footer shows unless a Pro/trial/legacy college hid it', () => {
    const hidden = branding({ hidePoweredBy: true })
    expect(poweredByVisible({ plan: 'PRO', status: 'ACTIVE' }, hidden)).toBe(false)
    expect(poweredByVisible({ plan: 'PLUS', status: 'ACTIVE' }, hidden)).toBe(true)
    expect(poweredByVisible({ plan: 'CORE', status: 'ACTIVE' }, hidden)).toBe(true)
    // Trial evaluates everything; legacy (no subscription) full access.
    expect(poweredByVisible({ plan: 'PLUS', status: 'TRIALING' }, hidden)).toBe(false)
    expect(poweredByVisible(null, hidden)).toBe(false)
    // Lapsed = read-only, footer returns.
    expect(poweredByVisible({ plan: 'PRO', status: 'LAPSED' }, hidden)).toBe(true)
    // Not hidden in settings = always visible.
    expect(poweredByVisible({ plan: 'PRO', status: 'ACTIVE' }, branding())).toBe(true)
  })
})

describe('tenant slug from host', () => {
  it('is inactive without a root domain', () => {
    expect(tenantSlugFromHost('vesit.varsiq.in', undefined)).toBeNull()
    expect(tenantSlugFromHost('vesit.varsiq.in', '')).toBeNull()
    expect(tenantSlugFromHost('vesit.varsiq.in', null)).toBeNull()
  })

  it('resolves one label under the root domain', () => {
    expect(tenantSlugFromHost('vesit.varsiq.in', 'varsiq.in')).toBe('vesit')
    expect(tenantSlugFromHost('VESIT.VARSIQ.IN:443', 'varsiq.in')).toBe('vesit')
    expect(tenantSlugFromHost('demo-college.varsiq.in.', 'varsiq.in')).toBe('demo-college')
  })

  it('rejects root, reserved, nested and foreign hosts', () => {
    expect(tenantSlugFromHost('varsiq.in', 'varsiq.in')).toBeNull()
    expect(tenantSlugFromHost('www.varsiq.in', 'varsiq.in')).toBeNull()
    expect(tenantSlugFromHost('app.varsiq.in', 'varsiq.in')).toBeNull()
    expect(tenantSlugFromHost('a.b.varsiq.in', 'varsiq.in')).toBeNull()
    expect(tenantSlugFromHost('vesit.evil.com', 'varsiq.in')).toBeNull()
    expect(tenantSlugFromHost('evilvarsiq.in', 'varsiq.in')).toBeNull()
    expect(tenantSlugFromHost('-bad-.varsiq.in', 'varsiq.in')).toBeNull()
    expect(tenantSlugFromHost(null, 'varsiq.in')).toBeNull()
    expect(tenantSlugFromHost('vesit varsiq.in', 'varsiq.in')).toBeNull()
  })
})

describe('per-tenant email-from', () => {
  it('validates sender shapes', () => {
    expect(isValidEmailFrom('noreply@vesit.edu.in')).toBe(true)
    expect(isValidEmailFrom('VESIT <noreply@vesit.edu.in>')).toBe(true)
    expect(isValidEmailFrom('not-an-email')).toBe(false)
    expect(isValidEmailFrom('a@b')).toBe(false)
    expect(isValidEmailFrom(null)).toBe(false)
  })

  it('uses tenant sender only when domain-verified', () => {
    const unverified = branding({ emailFrom: 'noreply@vesit.edu.in' })
    expect(resolveEmailFrom({ branding: unverified, globalFrom: 'Global <g@x.in>' })).toBe(
      'Global <g@x.in>',
    )
    const verified = branding({ emailFrom: 'noreply@vesit.edu.in', emailDomainVerified: true })
    expect(resolveEmailFrom({ branding: verified, globalFrom: 'Global <g@x.in>' })).toBe(
      'College Companion <noreply@vesit.edu.in>',
    )
    const named = branding({
      emailFrom: 'VESIT <noreply@vesit.edu.in>',
      emailDomainVerified: true,
      productName: 'VESIT Campus',
    })
    expect(resolveEmailFrom({ branding: named })).toBe('VESIT <noreply@vesit.edu.in>')
    // Bare address + renamed product → product display name.
    const renamed = branding({
      emailFrom: 'noreply@vesit.edu.in',
      emailDomainVerified: true,
      productName: 'VESIT Campus',
    })
    expect(resolveEmailFrom({ branding: renamed })).toBe('VESIT Campus <noreply@vesit.edu.in>')
    // Verified flag but malformed address → global fallback, never spoof.
    const malformed = branding({ emailFrom: 'garbage', emailDomainVerified: true })
    expect(resolveEmailFrom({ branding: malformed })).toContain('onboarding@resend.dev')
    expect(resolveEmailFrom({ branding: branding() })).toContain('onboarding@resend.dev')
  })
})

describe('branding settings parsing', () => {
  it('defaults when absent, survives partial/malformed values', () => {
    expect(parseCollegeSettings({}).branding).toEqual(DEFAULT_BRANDING)
    expect(parseCollegeSettings(null).branding).toEqual(DEFAULT_BRANDING)
    const partial = parseCollegeSettings({ branding: { productName: 'VESIT Campus' } })
    expect(partial.branding.productName).toBe('VESIT Campus')
    expect(partial.branding.hidePoweredBy).toBe(false)
    // One malformed field must not reset the rest of the settings.
    const malformed = parseCollegeSettings({
      lateGraceHours: 12,
      branding: { supportEmail: 'not-an-email', productName: 'X' },
    })
    expect(malformed.lateGraceHours).toBe(12)
    expect(malformed.branding.supportEmail).toBeNull()
    expect(malformed.branding.productName).toBe('X')
  })

  it('product name falls back to College Companion', () => {
    expect(productNameOf(branding())).toBe('College Companion')
    expect(productNameOf(branding({ productName: '  ' }))).toBe('College Companion')
    expect(productNameOf(branding({ productName: 'VESIT Campus' }))).toBe('VESIT Campus')
  })
})

describe('companion small talk', () => {
  it('classifies greetings, acks, thanks and byes', () => {
    for (const msg of ['hi', 'Hello', 'hey!', 'good morning', 'namaste']) {
      expect(smallTalkKind(msg)).toBe('greeting')
    }
    for (const msg of ['ok', 'okay', 'yes', 'no', 'hmm', '👍', 'got it', 'theek hai', '👍👍']) {
      expect(smallTalkKind(msg)).toBe('ack')
    }
    for (const msg of ['thanks', 'thank you', 'thank you so much', 'ok thanks', '🙏']) {
      expect(smallTalkKind(msg)).toBe('thanks')
    }
    for (const msg of ['bye', 'good night']) {
      expect(smallTalkKind(msg)).toBe('bye')
    }
  })

  it('real questions are never small talk', () => {
    for (const msg of [
      'ok what is my attendance?',
      'hi, when is my exam?',
      'thanks, and my grades?',
      'yes please tell me my timetable',
      'what is Aarav attendance',
      'hello sir I need leave tomorrow',
      'no',
    ]) {
      if (msg === 'no') continue // bare "no" is an ack by design
      expect(smallTalkKind(msg)).toBeNull()
    }
    expect(smallTalkKind('')).toBeNull()
    expect(smallTalkKind('   ')).toBeNull()
  })

  it('replies are one short line, no name greeting', () => {
    for (const msg of ['ok', 'hi', 'thanks', 'bye']) {
      const reply = smallTalkReply(msg)
      expect(reply).toBeTruthy()
      expect(reply).not.toContain('\n')
      expect(reply!.length).toBeLessThan(90)
    }
    expect(smallTalkReply('what is my attendance?')).toBeNull()
  })

  it('small talk writes no quota-counted status', () => {
    // The canned path logs nothing; guard the counting rule it
    // relies on if a status is ever added for it.
    expect(countsTowardAiCap('UNAVAILABLE')).toBe(false)
    expect(countsTowardAiCap('OK')).toBe(true)
  })
})
