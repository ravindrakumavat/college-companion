// Small in-memory burst limiter (Phase 4, D2).
//
// Serverless honesty: on Vercel each instance has its own memory,
// so this is a per-instance burst guard, not a global quota. It
// exists to blunt a single client hammering an endpoint from one
// connection; the hard limits that must hold globally live in the
// database (AI daily caps counted from AiRequestLog, login lockout
// on the User row). Never use this as the only defence for
// something that costs money or grants access.

export type BurstLimiter = {
  /** Record a hit for `key`; false when the burst limit is exceeded. */
  allow(key: string, now?: number): boolean
}

const MAX_KEYS = 10_000

export function createBurstLimiter(maxHits: number, windowMs: number): BurstLimiter {
  const hits = new Map<string, number[]>()
  return {
    allow(key, now = Date.now()) {
      const cutoff = now - windowMs
      const recent = (hits.get(key) ?? []).filter((t) => t > cutoff)
      if (recent.length >= maxHits) {
        hits.set(key, recent)
        return false
      }
      recent.push(now)
      hits.set(key, recent)
      // Bound memory: drop oldest-inserted keys when oversized.
      if (hits.size > MAX_KEYS) {
        for (const oldest of hits.keys()) {
          hits.delete(oldest)
          if (hits.size <= MAX_KEYS) break
        }
      }
      return true
    },
  }
}
