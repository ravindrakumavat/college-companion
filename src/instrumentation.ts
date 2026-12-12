// Server error capture hook (Phase 4, D4). Next calls
// onRequestError for unhandled server errors (RSC renders, route
// handlers, Server Actions). We forward to the monitoring plug-in
// (src/lib/monitoring.ts) — a no-op until SENTRY_DSN is set.
// Client-side errors surface through error.tsx's digest; the
// server copy of the same error lands here.

export async function register(): Promise<void> {
  // Nothing to initialise: the monitoring plug-in is stateless
  // (plain fetch per event, env-checked per call).
}

export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
): Promise<void> {
  const { captureException } = await import('./lib/monitoring')
  captureException(error, `request ${request.method} ${request.path}`)
}
