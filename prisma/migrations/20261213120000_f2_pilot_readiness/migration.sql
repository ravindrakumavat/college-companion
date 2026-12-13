-- Phase 6 F2: pilot product readiness.
-- FeatureRequest log (tagged by tenant, grouped by normalised title
-- in the platform UI) + index review additions for hot reads
-- (dashboard/timetable/attendance/notifications/audit/metrics).
-- The complaints [collegeId, status] index is replaced by
-- [collegeId, status, createdAt], of which it is a prefix.

-- CreateEnum
CREATE TYPE "FeatureRequestStatus" AS ENUM ('NEW', 'PLANNED', 'BUILT', 'DECLINED');

-- CreateTable
CREATE TABLE "feature_requests" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "collegeId" TEXT,
    "requestedBy" TEXT NOT NULL,
    "requestedById" TEXT,
    "status" "FeatureRequestStatus" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feature_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "feature_requests_status_createdAt_idx" ON "feature_requests"("status", "createdAt");
CREATE INDEX "feature_requests_collegeId_createdAt_idx" ON "feature_requests"("collegeId", "createdAt");

-- AddForeignKey
ALTER TABLE "feature_requests" ADD CONSTRAINT "feature_requests_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "feature_requests" ADD CONSTRAINT "feature_requests_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Index review (F2)
CREATE INDEX "user_roles_collegeId_role_idx" ON "user_roles"("collegeId", "role");
CREATE INDEX "enrolments_collegeId_sectionId_idx" ON "enrolments"("collegeId", "sectionId");
CREATE INDEX "attendance_sessions_collegeId_heldAt_idx" ON "attendance_sessions"("collegeId", "heldAt");
CREATE INDEX "submissions_collegeId_studentId_submittedAt_idx" ON "submissions"("collegeId", "studentId", "submittedAt");
CREATE INDEX "timetable_slots_collegeId_facultyId_dayOfWeek_idx" ON "timetable_slots"("collegeId", "facultyId", "dayOfWeek");
DROP INDEX "complaints_collegeId_status_idx";
CREATE INDEX "complaints_collegeId_status_createdAt_idx" ON "complaints"("collegeId", "status", "createdAt");
CREATE INDEX "complaint_history_collegeId_action_createdAt_idx" ON "complaint_history"("collegeId", "action", "createdAt");
CREATE INDEX "notifications_collegeId_userId_createdAt_idx" ON "notifications"("collegeId", "userId", "createdAt");
CREATE INDEX "audit_logs_actorId_createdAt_idx" ON "audit_logs"("actorId", "createdAt");
