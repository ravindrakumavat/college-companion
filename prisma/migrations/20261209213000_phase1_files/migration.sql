-- Phase 1 T3 (Files): scan-status plumbing on File. No scanning
-- provider is configured yet, so every file starts UNSCANNED.
-- CreateEnum
CREATE TYPE "FileScanStatus" AS ENUM ('UNSCANNED', 'PENDING', 'CLEAN', 'INFECTED');

-- AlterTable
ALTER TABLE "files" ADD COLUMN "scanStatus" "FileScanStatus" NOT NULL DEFAULT 'UNSCANNED',
ADD COLUMN "scannedAt" TIMESTAMP(3);
