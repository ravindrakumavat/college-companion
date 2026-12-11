-- C1 (Phase 3): AI companion core — one row per companion request
-- attempt (answered, cap/kill-switch refusal, or provider failure).
-- The hard daily caps (20/user, 200/college, Asia/Kolkata day) are
-- counted from this table, and per-college AI usage is measured from
-- it. Question/answer text is deliberately not stored. No other
-- schema changes in this slice.

-- CreateEnum
CREATE TYPE "AiRequestStatus" AS ENUM ('OK', 'UNAVAILABLE', 'CAP_USER', 'CAP_COLLEGE', 'KILL_SWITCH', 'NO_KEY', 'PROVIDER_ERROR', 'QUOTA');

-- CreateEnum
CREATE TYPE "AiFeedback" AS ENUM ('HELPFUL', 'REPORTED');

-- CreateTable
CREATE TABLE "ai_request_logs" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" "AiRequestStatus" NOT NULL,
    "promptTokens" INTEGER,
    "completionTokens" INTEGER,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "feedback" "AiFeedback",
    "feedbackNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_request_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_request_logs_collegeId_createdAt_idx" ON "ai_request_logs"("collegeId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_request_logs_userId_createdAt_idx" ON "ai_request_logs"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "ai_request_logs" ADD CONSTRAINT "ai_request_logs_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_request_logs" ADD CONSTRAINT "ai_request_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
