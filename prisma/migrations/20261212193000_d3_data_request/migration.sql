-- D3 (Phase 4): data-subject requests — DPDP export/deletion
-- workflow. EXPORT rows record self-serve downloads (already
-- FULFILLED; they also rate-limit exports to one per user per day).
-- DELETE rows are reviewed by a college admin of the same college;
-- fulfilment anonymises the user row and revokes credentials and
-- sessions — attendance/grades/complaints are never hard-deleted.
-- collegeId is nullable only for a platform super-admin's own
-- export. No other schema changes in this slice.

-- CreateEnum
CREATE TYPE "DataRequestType" AS ENUM ('EXPORT', 'DELETE');

-- CreateEnum
CREATE TYPE "DataRequestStatus" AS ENUM ('PENDING', 'FULFILLED', 'REJECTED');

-- CreateTable
CREATE TABLE "data_requests" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT,
    "userId" TEXT NOT NULL,
    "type" "DataRequestType" NOT NULL,
    "status" "DataRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "decisionReason" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "data_requests_collegeId_status_createdAt_idx" ON "data_requests"("collegeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "data_requests_userId_type_createdAt_idx" ON "data_requests"("userId", "type", "createdAt");

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
