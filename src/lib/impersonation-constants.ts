// Impersonation constants shared between the server mechanics
// (impersonation.ts) and the client UI (tenant-detail-view.tsx).
// No imports — this file must stay importable from Client Components.
// impersonation.ts pulls in Prisma/pg, which cannot bundle for the
// browser; importing the constant from there breaks the build.
export const IMPERSONATOR_COOKIE = 'cc.impersonator'

/** The impersonation ceiling from the Phase 2 spec: 30 minutes,
 * non-renewable. */
export const MAX_IMPERSONATION_MINUTES = 30
