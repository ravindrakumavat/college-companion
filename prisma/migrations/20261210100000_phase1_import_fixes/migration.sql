-- Add a content hash to ImportJob so commit can detect a changed file
-- even when its name and row count match the preview.
-- Add a per-college unique index on rollNumber (the backstop for the
-- import duplicate rule). rollNumber is nullable and Postgres treats
-- NULLs as distinct, so users without a roll number are unaffected.
-- Existing seeded roll numbers are unique, so this applies cleanly.

-- AlterTable
ALTER TABLE "import_jobs" ADD COLUMN     "contentHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_collegeId_rollNumber_key" ON "users"("collegeId", "rollNumber");
