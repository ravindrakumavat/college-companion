-- Phase 5 E1: plans, billing, limits, lapse.
-- Subscription lifecycle gains LAPSED (read-only after grace);
-- invoices gain ISSUED, plan/seats, GST split, Razorpay ids and
-- the period they pay for. College gains state/gstin for GST
-- place-of-supply. Demo tenant VESIT is moved to PRO with AI on so
-- feature gates never remove features verification relies on.

-- AlterEnum
ALTER TYPE "SubscriptionStatus" ADD VALUE 'LAPSED';
ALTER TYPE "InvoiceStatus" ADD VALUE 'ISSUED';

-- AlterTable
ALTER TABLE "colleges" ADD COLUMN "state" TEXT;
ALTER TABLE "colleges" ADD COLUMN "gstin" TEXT;

ALTER TABLE "subscriptions" ADD COLUMN "graceDays" INTEGER NOT NULL DEFAULT 14;

ALTER TABLE "invoices" ADD COLUMN "plan" "Plan";
ALTER TABLE "invoices" ADD COLUMN "studentCount" INTEGER;
ALTER TABLE "invoices" ADD COLUMN "subtotalPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "invoices" ADD COLUMN "cgstPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "invoices" ADD COLUMN "sgstPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "invoices" ADD COLUMN "igstPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "invoices" ADD COLUMN "razorpayOrderId" TEXT;
ALTER TABLE "invoices" ADD COLUMN "razorpayPaymentId" TEXT;
ALTER TABLE "invoices" ADD COLUMN "periodStart" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN "periodEnd" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN "dueAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "invoices_razorpayOrderId_key" ON "invoices"("razorpayOrderId");

-- Demo tenant: VESIT exercises every feature in verification
-- (complaints, reports, email dispatch, AI companion, calendar
-- feed), so it sits on PRO with the AI switch on. Real tenants are
-- untouched.
UPDATE "subscriptions" SET "plan" = 'PRO', "aiEnabled" = true
WHERE "collegeId" IN (SELECT "id" FROM "colleges" WHERE "slug" = 'vesit');
