// Feature-request log grouping (Phase 6, F2). Pure module: the same
// idea asked by several colleges is several rows; grouping by
// normalised title turns "build what multiple colleges need" into a
// count of distinct requesting colleges.

export type FeatureRequestStatus = 'NEW' | 'PLANNED' | 'BUILT' | 'DECLINED'

export type FeatureRequestItem = {
  id: string
  title: string
  description: string | null
  collegeId: string | null
  collegeName: string | null
  requestedBy: string
  status: FeatureRequestStatus
  createdAt: string
}

export type FeatureRequestGroup = {
  /** Normalised title used as the group key. */
  key: string
  /** Display title: the most recent request's wording. */
  title: string
  /** Distinct colleges that asked (platform-logged, college-less
   * requests do not inflate the count). */
  collegeCount: number
  collegeNames: string[]
  requests: FeatureRequestItem[]
  latestAt: string
}

/** Lowercase, collapse whitespace, strip trailing punctuation so
 * "Bulk SMS alerts", "bulk  sms alerts." group together. */
export function normaliseFeatureTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '')
}

const STATUS_RANK: Record<FeatureRequestStatus, number> = {
  NEW: 0,
  PLANNED: 1,
  BUILT: 2,
  DECLINED: 3,
}

/** Group requests by normalised title. Groups sort by requesting-
 * college count (most wanted first), then most recent activity.
 * Requests inside a group sort newest first. */
export function groupFeatureRequests(items: FeatureRequestItem[]): FeatureRequestGroup[] {
  const byKey = new Map<string, FeatureRequestItem[]>()
  for (const item of items) {
    const key = normaliseFeatureTitle(item.title)
    const list = byKey.get(key)
    if (list) list.push(item)
    else byKey.set(key, [item])
  }
  const groups: FeatureRequestGroup[] = []
  for (const [key, requests] of byKey) {
    const sorted = [...requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const collegeNames = [
      ...new Set(sorted.map((r) => r.collegeName).filter((n): n is string => Boolean(n))),
    ]
    groups.push({
      key,
      title: sorted[0].title,
      collegeCount: new Set(sorted.map((r) => r.collegeId).filter(Boolean)).size,
      collegeNames,
      requests: sorted,
      latestAt: sorted[0].createdAt,
    })
  }
  return groups.sort(
    (a, b) => b.collegeCount - a.collegeCount || b.latestAt.localeCompare(a.latestAt),
  )
}

/** The status a group is "in": the least-advanced status among its
 * requests, so a group with one NEW row never looks done. */
export function groupStatus(group: FeatureRequestGroup): FeatureRequestStatus {
  return group.requests.reduce<FeatureRequestStatus>(
    (acc, r) => (STATUS_RANK[r.status] < STATUS_RANK[acc] ? r.status : acc),
    'DECLINED',
  )
}
