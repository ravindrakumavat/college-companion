-- Phase 5 E2: onboarding + demo + help.
-- College gains isDemo (seeded fake tenant, super-admin resettable).
-- CollegeSignupRequest stores public /request-access submissions;
-- approval is manual and creates the tenant via the platform path.

-- CreateEnum
CREATE TYPE "SignupRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "colleges" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "college_signup_requests" (
    "id" TEXT NOT NULL,
    "collegeName" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT,
    "approxStudents" INTEGER,
    "message" TEXT,
    "status" "SignupRequestStatus" NOT NULL DEFAULT 'PENDING',
    "decisionReason" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "collegeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "college_signup_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "college_signup_requests_status_createdAt_idx" ON "college_signup_requests"("status", "createdAt");
CREATE INDEX "college_signup_requests_contactEmail_createdAt_idx" ON "college_signup_requests"("contactEmail", "createdAt");

-- AddForeignKey
ALTER TABLE "college_signup_requests" ADD CONSTRAINT "college_signup_requests_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "college_signup_requests" ADD CONSTRAINT "college_signup_requests_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE SET NULL ON UPDATE CASCADE;
