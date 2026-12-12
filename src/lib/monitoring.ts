import 'server-only'

// Error-tracking plug-in (Phase 4, D4). Sentry free tier via its
// envelope HTTP API with plain fetch — no SDK dependency (same
// pattern as Resend/Gemini: one less heavy package in the bundle,
// exact-pin discipline intact, and the surface we need is tiny:
// capture an exception with a stack).
//
// Plug-in rule: SENTRY_DSN unset = complete no-op; the app behaves
// exactly as before. When Ravindra creates the Sentry project and
// pastes the DSN into Vercel env, capture starts with no code
// change. Setup steps: docs/operations.md.
//
// Privacy: events carry the error message/stack, environment,
// release (commit SHA) and a caller-supplied label only. No user
// ids, emails, request bodies or tenant data are attached — error
// messages in this codebase are written to be safe to log (provider
// bodies/keys are never echoed; see email.ts, ai/provider.ts).

export type ParsedDsn = {
  /** Envelope ingest endpoint for the project. */
  envelopeUrl: string
  publicKey: string
  projectId: string
}

/** Parse a Sentry DSN (https://<key>@<host>/<projectId>).
 * Returns null for anything malformed — monitoring must never
 * throw into product code. */
export function parseSentryDsn(dsn: string | undefined): ParsedDsn | null {
  if (!dsn) return null
  try {
    const url = new URL(dsn)
    const publicKey = url.username
    const projectId = url.pathname.replace(/^\//, '')
    if (!publicKey || !projectId || !/^\d+$/.test(projectId)) return null
    return {
      envelopeUrl: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
      publicKey,
      projectId,
    }
  } catch {
    return null
  }
}

export type SentryEvent = {
  event_id: string
  timestamp: string
  platform: 'node'
  level: 'error'
  environment: string
  release?: string
  tags: { label: string }
  exception: {
    values: { type: string; value: string; stacktrace?: { frames: SentryFrame[] } }[]
  }
}

type SentryFrame = { filename: string; function?: string; lineno?: number; colno?: number }

/** Parse the top frames of a V8 stack string into Sentry frames
 * (oldest first, as Sentry expects). Best-effort: unparseable
 * lines are skipped, never thrown. */
export function parseStack(stack: string | undefined): SentryFrame[] {
  if (!stack) return []
  const frames: SentryFrame[] = []
  for (const line of stack.split('\n').slice(1, 31)) {
    const match = line.match(/at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?\s*$/)
    if (!match) continue
    frames.push({
      filename: match[2],
      function: match[1] || undefined,
      lineno: Number(match[3]),
      colno: Number(match[4]),
    })
  }
  return frames.reverse()
}

export function buildSentryEvent(input: {
  error: unknown
  label: string
  environment: string
  release?: string | null
  eventId: string
  now?: Date
}): SentryEvent {
  const err = input.error instanceof Error ? input.error : new Error(String(input.error))
  const frames = parseStack(err.stack)
  return {
    event_id: input.eventId.replace(/-/g, ''),
    timestamp: (input.now ?? new Date()).toISOString(),
    platform: 'node',
    level: 'error',
    environment: input.environment,
    ...(input.release ? { release: input.release } : {}),
    tags: { label: input.label },
    exception: {
      values: [
        {
          type: err.name || 'Error',
          value: err.message.slice(0, 1000),
          ...(frames.length ? { stacktrace: { frames } } : {}),
        },
      ],
    },
  }
}

/** Envelope wire format: header line, item header line, payload. */
export function buildEnvelope(dsn: ParsedDsn, event: SentryEvent): string {
  const header = JSON.stringify({
    event_id: event.event_id,
    dsn: undefined,
    sent_at: event.timestamp,
  })
  const itemHeader = JSON.stringify({ type: 'event', content_type: 'application/json' })
  void dsn
  return `${header}\n${itemHeader}\n${JSON.stringify(event)}`
}

export function isMonitoringConfigured(): boolean {
  return parseSentryDsn(process.env.SENTRY_DSN) !== null
}

/** Fire-and-forget capture. Never throws, never blocks the caller
 * beyond a short timeout, no-op without a DSN. Callers keep their
 * existing console.error — Vercel logs stay the first resort. */
export function captureException(error: unknown, label: string): void {
  const dsn = parseSentryDsn(process.env.SENTRY_DSN)
  if (!dsn) return
  const event = buildSentryEvent({
    error,
    label,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'development',
    release: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    eventId: crypto.randomUUID(),
  })
  void fetch(dsn.envelopeUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-sentry-envelope',
      'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${dsn.publicKey}, sentry_client=college-companion/1.0`,
    },
    body: buildEnvelope(dsn, event),
    signal: AbortSignal.timeout(5000),
  }).catch(() => undefined)
}
