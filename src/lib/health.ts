// Health check shape (Phase 4, D4). Pure + injectable so the
// /api/health route and the /status page share one implementation
// and unit tests never need a database.
//
// The payload deliberately carries no secrets and no tenant data:
// ok flag, database reachability, deploy commit (Vercel env, short
// SHA — already public in the repo), and a timestamp. Uptime
// monitors and the GitHub Actions cron in docs/operations.md poll
// this; a 503 means "page someone", a 200 means the app and its
// database both answer.

export type HealthReport = {
  ok: boolean
  db: 'up' | 'down'
  commit: string | null
  timestamp: string
}

export function buildHealthReport(input: {
  dbUp: boolean
  commit?: string | null
  now?: Date
}): HealthReport {
  return {
    ok: input.dbUp,
    db: input.dbUp ? 'up' : 'down',
    commit: input.commit ? input.commit.slice(0, 7) : null,
    timestamp: (input.now ?? new Date()).toISOString(),
  }
}

/** Run the DB ping with a hard timeout so a hung connection pool
 * reports "down" instead of hanging the health endpoint (which
 * would look identical to a dead app to a monitor). */
export async function checkHealth(input: {
  ping: () => Promise<unknown>
  commit?: string | null
  timeoutMs?: number
  now?: Date
}): Promise<HealthReport> {
  const timeoutMs = input.timeoutMs ?? 3000
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      input.ping(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('health ping timed out')), timeoutMs)
      }),
    ])
    return buildHealthReport({ dbUp: true, commit: input.commit, now: input.now })
  } catch {
    return buildHealthReport({ dbUp: false, commit: input.commit, now: input.now })
  } finally {
    if (timer) clearTimeout(timer)
  }
}
