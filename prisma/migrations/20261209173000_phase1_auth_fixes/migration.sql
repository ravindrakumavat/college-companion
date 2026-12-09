-- Phase 1 auth fixes (review pass, 2026-12-09).
-- `audit_logs.collegeId` becomes nullable: platform super-admins belong
-- to no college, and their actions must still be audit rows — the old
-- non-nullable column forced writeAudit to drop them to the server log.
-- Hand-authored (no live DB at authoring time); the change is a single
-- ALTER COLUMN, no data movement.
-- AlterTable
ALTER TABLE "audit_logs" ALTER COLUMN "collegeId" DROP NOT NULL;
