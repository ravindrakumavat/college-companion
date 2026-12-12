import type { AiRequestStatus } from '@prisma/client'

// AI cap counting rules (Phase 3, C1), pure: attempts that reach
// the cap checks or the provider count toward the caps, so a
// failing provider cannot be hammered. NO_KEY / KILL_SWITCH /
// UNAVAILABLE refusals do not burn quota.

export const AI_USER_DAILY_CAP = 20
export const AI_COLLEGE_DAILY_CAP = 200

export const COUNTED_AI_STATUSES: AiRequestStatus[] = [
  'OK',
  'PROVIDER_ERROR',
  'QUOTA',
  'CAP_USER',
  'CAP_COLLEGE',
]

export function countsTowardAiCap(status: AiRequestStatus): boolean {
  return COUNTED_AI_STATUSES.includes(status)
}

/** Subscription.aiDailyCap may only LOWER the college cap. */
export function collegeAiCap(aiDailyCap: number | null | undefined): number {
  return Math.min(AI_COLLEGE_DAILY_CAP, aiDailyCap ?? AI_COLLEGE_DAILY_CAP)
}

export function aiRemainingToday(userUsed: number): number {
  return Math.max(0, AI_USER_DAILY_CAP - userUsed)
}
