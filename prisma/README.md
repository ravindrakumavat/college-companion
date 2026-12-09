# Prisma — College Companion database (Phase 0)

## Choice: Prisma 7.10.1 (stable)

The production plan allows Prisma or Drizzle; **Prisma is the pick** — its
`migrate diff` workflow produces reviewable SQL, and the generated client
gives the Phase 1 data-access layer typed queries with no extra query builder.

Pinned to **7.10.1**, the latest stable at install time. `npm install prisma`
on 2026-12-09 resolved to **8.0.0-rc.42** (a release candidate was the npm
`latest` tag that day); the RC was deliberately downgraded — a release
candidate has no place in a product that will hold real student data.
`@prisma/client` is pinned to the same **7.10.1**; CLI and client majors must
match.

## Layout

- `schema.prisma` — PostgreSQL, all 8 groups from the Phase 0 spec
  (29 models). Table names are `@@map`ped to the spec's snake_case names
  (`colleges`, `users`, `attendance_records`, …).
- `seed.ts` — one demo college (VESIT) mirroring `src/lib/mock-data.ts`.
  Demo data only. Run with `npm run db:seed`.
- `migrations/<timestamp>_init/migration.sql` — initial migration, generated
  with `prisma migrate diff` (see "Migration SQL" below).

## Rules enforced in the schema

- `college_id` + `created_at` + `updated_at` on every tenant table. (The
  `College` row itself is the tenant, so it carries no `college_id`.)
- Email unique **per college** (`@@unique([collegeId, email])`), not globally.
  Platform super-admins have `collegeId = null`; their emails are protected
  by the partial unique index below, because PostgreSQL treats `NULL` as
  distinct in a normal unique index.
- No duplicate enrolment in the same subject + term
  (`@@unique([studentId, subjectId, termId])`).
- One record per student per attendance session
  (`@@unique([sessionId, studentId])`); one submission per student per
  assignment; one grade per submission.
- Soft-delete (`deletedAt`) on attendance sessions/records, assignments,
  grades, files, notes, announcements and complaints — dispute-value records
  are never hard-deleted. Complaint replies and submissions also carry
  `deletedAt`, so the dispute trail is consistent.
- Plan, AI and storage limits live on `Subscription`, the single source of
  truth for the tier model — `College` carries no `plan`, `aiEnabled`,
  `aiDailyCap` or `storageQuotaMb` fields (its `settings` Json is untyped
  for now; typing per-college config is Phase 1 work).
- Grades store `marks` and `totalMarks` both as `Decimal`, so fractional
  marks never lose precision.
- `complaint_history` and `audit_logs` are append-only: application code
  never updates or deletes their rows — and they carry no `updatedAt`
  column at all, so nothing can even pretend to update them.
- Grades have a `released` flag; unreleased grades are invisible to students.
- `complaint_history` and `audit_logs` are append-only: application code
  never updates or deletes their rows.
- Deleting a college, term or subject with dependent records is blocked
  (`onDelete: Restrict`); references to people use `SetNull`, so deactivating
  a user never destroys the records they created.
- Indexes on `college_id` + student + subject + date from the start
  (see the `@@index` lines in the schema).

## Partial unique indexes (hand-appended to the migration SQL)

Prisma's schema language cannot express these three, so they are appended by
hand to `migrations/<timestamp>_init/migration.sql` after generation, with
comments marking them. If the migration is ever regenerated with
`migrate dev`, re-append them.

```sql
-- One active term per college.
CREATE UNIQUE INDEX "terms_one_active_per_college"
  ON "terms" ("collegeId") WHERE "isActive" = true;

-- Super-admin emails (college_id IS NULL) are globally unique.
CREATE UNIQUE INDEX "users_superadmin_email_unique"
  ON "users" ("email") WHERE "collegeId" IS NULL;

-- A user can hold the SUPER_ADMIN role at most once across all colleges.
-- (PostgreSQL treats NULLs as distinct, so the normal
-- @@unique([userId, role, collegeId]) does not stop duplicate
-- (userId, SUPER_ADMIN, NULL) rows.)
CREATE UNIQUE INDEX "user_roles_superadmin_unique"
  ON "user_roles" ("userId", "role") WHERE "collegeId" IS NULL;
```

## Migration SQL

Generate (no live database needed — `migrate diff` works from the schema
alone). `DATABASE_URL` must be set for the config to load, but any
placeholder value works here — nothing connects:

```bash
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/college_companion" \
  npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma \
  --script > prisma/migrations/<YYYYMMDDHHMMSS>_init/migration.sql
```

Then append the three partial unique indexes above, and run
`npx prisma validate`.

> **Status 2026-12-09: the initial migration `20261209094547_init` IS
> generated** (29 `CREATE TABLE`s + the three hand-appended partial unique
> indexes) and the schema validates. The engine problem is resolved: the
> schema-engine binary was fetched with `curl` from
> `binaries.prisma.sh/all_commits/<engines-version>/debian-openssl-3.0.x/`
> (the Node download path through the egress proxy resets with ECONNRESET;
> curl works) and placed in the local engines cache
> `~/.cache/prisma/master/<engines-version>/debian-openssl-3.0.x/` with its
> `.sha256` files, after which Prisma picked it up without downloading.
> This was done with the user's explicit go-ahead (2026-12-09 15:03).
> On a fresh machine with working egress, `prisma generate` / `validate`
> download the engine themselves — no manual step needed.

## Prisma 7 notes (why the layout looks different from Prisma 5/6 guides)

- `schema.prisma` has **no `url`** in the datasource block — Prisma 7 removed
  it. The URL lives in `prisma.config.ts` (project root) for Migrate, via
  `defineConfig({ datasource: { url: env('DATABASE_URL') } })`.
- Runtime code (seed, and Phase 1's data-access layer) must pass a **driver
  adapter** to `PrismaClient`: `new PrismaClient({ adapter: new PrismaPg({
connectionString: process.env.DATABASE_URL }) })` (`@prisma/adapter-pg`
  - `pg`). Plain `new PrismaClient()` throws at runtime in Prisma 7.
- `migrate diff` uses `--to-schema`, not the removed `--to-schema-datamodel`.

## Running migrations

```bash
# Development (applies pending migrations, prompts to create new ones):
DATABASE_URL="postgresql://user:pass@localhost:5432/college_companion_dev" npx prisma migrate dev

# Staging / production (applies pending migrations, never creates any):
DATABASE_URL="postgresql://<staging-host>/college_companion_staging" npx prisma migrate deploy
```

A staging `DATABASE_URL` is required before `migrate deploy` or the seed can
run anywhere except a local scratch database. Never commit a real
`DATABASE_URL` — copy `.env.example` to `.env.local` and fill it in there.

## Seeding

```bash
npm run db:seed   # tsx prisma/seed.ts
```

Seeds one demo college (**VESIT**, slug `vesit`): 4 students, 5 faculty,
1 college admin, 1 platform super-admin, 6 subjects, enrolments, 209
attendance sessions with matching records, 6 assignments (2 submitted,
1 graded A and released), 20 timetable slots, 8 notes, 5 complaints, 5
announcements, 7 notifications, a CORE subscription + one paid demo invoice,
and one completed student-import job.

- Structural rows are **upserted**; transactional rows are deleted for the
  demo college first and re-created, so re-running the seed resets the demo
  college to a known state. It only ever touches the `vesit` college.
- Note file `storageKey`s are placeholders (`demo/vesit/notes/…`) — real
  object storage lands in Phase 1.
- **Demo password:** every seeded user gets the password from the
  `SEED_DEMO_PASSWORD` environment variable (see `.env.example`). There is
  no password in the seed or in this repo — set a throwaway value locally
  and **rotate it before any staging run**. Demo logins:
  `aarav.mehta@vesit.edu.in`, `admin@vesit.edu.in`,
  `platform@collegecompanion.app`.
- **Safety guard:** the seed refuses to run against a non-local database
  host unless `SEED_ALLOW_REMOTE=true` is set explicitly, so a careless
  seed can never wipe staging or production.
