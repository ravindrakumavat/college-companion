-- Add TimetableSlot.published (A3). The default backfills true, so
-- seeded and existing slots stay visible to students; only slots an
-- admin explicitly unpublished disappear from the student timetable
-- and the .ics export.

-- AlterTable
ALTER TABLE "timetable_slots" ADD COLUMN     "published" BOOLEAN NOT NULL DEFAULT true;
