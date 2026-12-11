import 'server-only'

import { getCollegeSettings } from '@/lib/college-settings'
import { PLACEHOLDER_STORAGE_KEY_PREFIX } from '@/lib/files/storage'
import { prisma } from '@/lib/prisma'

// Per-college storage quota (Phase 1, T3). The Blob store is a 1 GB
// free-tier store shared by all colleges, so each college gets a
// 500 MB default quota (College.settings.storageQuotaBytes). Two
// colleges at the default already fill the store, so there is no
// headroom beyond the first college — the default is a guard against
// one college filling the store, not billing: there is no overage,
// no purchase flow, and no per-college pricing in Phase 1.
// A per-college quota change is a settings edit, not a code change.
//
// The check reads usage, then the upload happens: two concurrent
// uploads can both pass and jointly exceed the quota. Accepted at
// pilot scale — a hard guarantee would need a serialized counter,
// which Phase 1 does not have.

/** Bytes of live user files for one college — the single definition
 * of "storage used", shared by the quota check and the settings page
 * (A5). Seeded demo files carry placeholder storage keys and occupy
 * zero Blob bytes, so they are excluded; soft-deleted files are
 * excluded too. The college logo is not a File row and is not
 * counted here. */
export async function collegeStorageUsedBytes(collegeId: string): Promise<number> {
  const used = await prisma.file.aggregate({
    // Seeded demo files carry placeholder storage keys (see
    // PLACEHOLDER_STORAGE_KEY_PREFIX) and occupy zero Blob bytes,
    // so they must not count against the quota.
    where: {
      collegeId,
      deletedAt: null,
      NOT: { storageKey: { startsWith: PLACEHOLDER_STORAGE_KEY_PREFIX } },
    },
    _sum: { sizeBytes: true },
  })
  return used._sum.sizeBytes ?? 0
}

/** Error message when the upload would exceed the quota, or null when it fits. */
export async function checkCollegeStorageQuota(
  collegeId: string,
  additionalBytes: number,
): Promise<string | null> {
  const [settings, usedBytes] = await Promise.all([
    getCollegeSettings(collegeId),
    collegeStorageUsedBytes(collegeId),
  ])
  if (usedBytes + additionalBytes <= settings.storageQuotaBytes) return null
  // additionalBytes is a delta on the resubmit path (new file minus the
  // superseded one), so it can go negative when the new file is smaller.
  // The check above is correct; only the message must never show a
  // negative size.
  const displayBytes = Math.max(additionalBytes, 0)
  return (
    `Your college has used ${formatMegabytes(usedBytes)} of its ` +
    `${formatMegabytes(settings.storageQuotaBytes)} file storage — ` +
    `this ${formatMegabytes(displayBytes)} file does not fit. ` +
    `You can free up space by deleting notes you uploaded; there is no admin file-management screen in the app yet.`
  )
}

function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`
}
