import { describe, expect, it } from 'vitest'

import { buildHealthReport, checkHealth } from '@/lib/health'
import { buildEnvelope, buildSentryEvent, parseSentryDsn, parseStack } from '@/lib/monitoring'

describe('health report', () => {
  it('reports ok with short commit when db is up', () => {
    const report = buildHealthReport({
      dbUp: true,
      commit: 'abcdef1234567890',
      now: new Date('2026-12-12T00:00:00Z'),
    })
    expect(report).toEqual({
      ok: true,
      db: 'up',
      commit: 'abcdef1',
      timestamp: '2026-12-12T00:00:00.000Z',
    })
  })

  it('reports down with null commit when db is down', () => {
    const report = buildHealthReport({ dbUp: false })
    expect(report.ok).toBe(false)
    expect(report.db).toBe('down')
    expect(report.commit).toBeNull()
  })

  it('checkHealth resolves up on ping success, down on failure', async () => {
    await expect(checkHealth({ ping: async () => 1 })).resolves.toMatchObject({ ok: true })
    await expect(
      checkHealth({
        ping: async () => {
          throw new Error('connection refused')
        },
      }),
    ).resolves.toMatchObject({ ok: false, db: 'down' })
  })

  it('checkHealth reports down when the ping hangs past the timeout', async () => {
    const report = await checkHealth({
      ping: () => new Promise(() => undefined),
      timeoutMs: 20,
    })
    expect(report.ok).toBe(false)
  })
})

describe('sentry dsn parsing', () => {
  it('parses a standard DSN into the envelope endpoint', () => {
    const parsed = parseSentryDsn('https://abc123@o42.ingest.sentry.io/4501')
    expect(parsed).toEqual({
      envelopeUrl: 'https://o42.ingest.sentry.io/api/4501/envelope/',
      publicKey: 'abc123',
      projectId: '4501',
    })
  })

  it('returns null for unset or malformed DSNs (no-op mode)', () => {
    expect(parseSentryDsn(undefined)).toBeNull()
    expect(parseSentryDsn('')).toBeNull()
    expect(parseSentryDsn('not a url')).toBeNull()
    expect(parseSentryDsn('https://host/no-key')).toBeNull()
    expect(parseSentryDsn('https://key@host/not-a-number')).toBeNull()
  })
})

describe('sentry event + envelope', () => {
  it('builds an event with label, environment, release and frames', () => {
    const error = new Error('boom')
    const event = buildSentryEvent({
      error,
      label: 'digest cron',
      environment: 'production',
      release: 'abc123',
      eventId: '12345678-1234-1234-1234-123456789abc',
      now: new Date('2026-12-12T00:00:00Z'),
    })
    expect(event.event_id).toBe('12345678123412341234123456789abc')
    expect(event.tags.label).toBe('digest cron')
    expect(event.environment).toBe('production')
    expect(event.release).toBe('abc123')
    expect(event.exception.values[0].value).toBe('boom')
  })

  it('wraps non-Error throwables', () => {
    const event = buildSentryEvent({
      error: 'string failure',
      label: 'test',
      environment: 'test',
      eventId: 'x',
    })
    expect(event.exception.values[0].value).toBe('string failure')
    expect(event.release).toBeUndefined()
  })

  it('envelope is header, item header, payload lines', () => {
    const dsn = parseSentryDsn('https://abc123@o42.ingest.sentry.io/4501')!
    const event = buildSentryEvent({
      error: new Error('boom'),
      label: 'test',
      environment: 'test',
      eventId: 'abc',
    })
    const lines = buildEnvelope(dsn, event).split('\n')
    expect(lines).toHaveLength(3)
    expect(JSON.parse(lines[1]).type).toBe('event')
    expect(JSON.parse(lines[2]).exception.values[0].value).toBe('boom')
  })

  it('parseStack extracts frames oldest-first and skips junk', () => {
    const stack = [
      'Error: boom',
      '    at inner (/app/src/lib/x.ts:10:5)',
      '    at outer (/app/src/app/page.tsx:20:3)',
      '    at node:internal/modules/run_main:1:1',
      'garbage line',
    ].join('\n')
    const frames = parseStack(stack)
    // Oldest first: node entrypoint, then outer, then inner.
    expect(frames.map((f) => f.function)).toEqual([undefined, 'outer', 'inner'])
    expect(frames[2]).toMatchObject({ filename: '/app/src/lib/x.ts', lineno: 10, colno: 5 })
    expect(parseStack(undefined)).toEqual([])
  })
})
