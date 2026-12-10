# Decisions — College Companion

Locked technical decisions. Change these only with a new dated entry below
explaining why; never silently rewrite an entry.

## ORM — Prisma 7.10.1 (locked in Phase 0, 2026-12-09)

- `prisma` and `@prisma/client` pinned to exactly `7.10.1` (no `^` range).
- Chosen because: the full 29-model schema, migrations and seed were built on
  Prisma in Phase 0; it fits the relational data (students, enrolments,
  attendance) and managed Postgres; the team already runs it on staging.
- Drizzle was offered in Phase 0 and NOT chosen. Do not switch ORMs and do
  not rewrite the Phase 0 schema or seed.

## Auth — Better Auth 1.7.30 (locked in Phase 1, 2026-12-09)

- `better-auth` pinned to exactly `1.7.30` (stable only; do NOT use
  `1.8.0-beta`).
- Users, sessions and accounts live in our own Postgres (Neon), via the
  Better Auth Prisma adapter. No hosted auth service.
- Chosen because: open-source framework (free, self-hosted, no vendor
  lock-in); Prisma adapter fits the existing stack; email+password,
  email verification, password reset and TOTP two-factor are built in;
  database sessions work with the existing Postgres.

## Rejected

- **Auth.js (NextAuth) — rejected 2026-12-09.** Reported as
  security-patch-only since September 2025. Do not install `next-auth`.
- **Supabase Auth, Clerk, or any hosted auth service — rejected.** Auth data
  stays in our own Postgres.
- **Better Auth Infrastructure — rejected.** That is the paid ($20/month)
  dashboard product. We use the free open-source framework only; do not sign
  up for it.

## Database — Neon Postgres + @prisma/adapter-pg 7.10.1 (locked in Phase 0)

- Managed Postgres via Neon (free tier, US East), wired into Vercel.
- Prisma connects through the `PrismaPg` driver adapter
  (`@prisma/adapter-pg`, exactly `7.10.1`).

## File storage — Vercel Blob (locked in Phase 1, 2026-12-09)

- Native on Vercel, per-college prefixes, short-lived signed URLs for
  downloads. Free tier.

## File storage — T3 implementation (2026-12-09)

- Store `college-companion-files`, PRIVATE access, 1 GB free tier,
  region IAD1 (Washington, D.C.). `BLOB_READ_WRITE_TOKEN` is set on
  Vercel for Production + Preview (with `BLOB_STORE_ID`).
- `@vercel/blob` pinned to exactly `2.9.0` (stable). Uploads use
  `put(key, file, { access: 'private', contentType })` with the
  per-college key from `buildStorageKey`
  (`college-<id>/<notes|submissions>/<uuid>/<safe-name>`).
- Downloads use the SDK's signed-URL mechanism, not a proxy and not
  a public URL: `issueSignedToken` scopes a token to the one
  pathname for `get` only, then `presignUrl` mints a URL that
  expires after 5 minutes. The SDK's `getDownloadUrl` only appends
  `?download=1` and signs nothing, so it is not used. The file
  never passes through the app server.
- Per-college quota: 500 MB default in `College.settings`
  (`storageQuotaBytes`), enforced at upload time by summing live
  `File.sizeBytes` per college (excluding seeded placeholder files,
  which occupy no Blob bytes). A guard against one college filling
  the shared 1 GB store, not billing — no overage or purchase flow.
  Two colleges at the 500 MB default already fill the store, so
  there is no headroom beyond the first college at the default.
  Admin visibility of quota usage (an admin seeing how much of the
  quota a college has used) is deferred to Phase 2: there is no
  admin surface in Phase 1, so nothing admin-visible exists yet.
- Virus scanning: `File.scanStatus` (`UNSCANNED` / `PENDING` /
  `CLEAN` / `INFECTED`, default `UNSCANNED`) plus nullable
  `scannedAt`, behind a `FileScanner` adapter interface
  (`src/lib/files/scan.ts`). No provider is configured, so the
  no-provider implementation returns no verdict and every file
  stays `UNSCANNED`. Downloads are NOT blocked on scan status in
  Phase 1; unscanned files are honestly labelled ("Not scanned for
  viruses yet") in the notes list where the download is offered.
- Resubmitted / deleted files no longer orphan blobs: the
  superseded File row is soft-deleted and its blob removed
  (best-effort) on resubmit; note delete removes the blob the same
  way. A blob that is already gone never fails the action.

## Email — Resend (locked in Phase 1, 2026-12-09)

- Transactional email provider for verification, password reset and invites.
  Free tier. `RESEND_API_KEY` required before staging verification of email
  flows.

## CSV import — T4 implementation (2026-12-10)

- Parser: `papaparse` pinned to exactly `5.7.1` (stable), `@types/papaparse`
  `5.5.2` (dev). Chosen because the spec names it, it runs on the server
  (no client-side parsing — the CSV is parsed from memory in the Server
  Action and discarded), and it handles quoted fields and line endings
  the way spreadsheets produce them. No other CSV library.
- Four types, columns derived from the schema + seed (no invented
  columns): students (`name, email, rollNumber, phone, departmentCode`),
  faculty (`name, email, phone, departmentCode`), subjects (`code, name,
departmentCode, termName, credits, color`), enrolments (`studentEmail,
subjectCode, sectionName, batchName, termName`). Templates are
  generated from the same column spec, so the template can never drift
  from the validator.
- Dry-run vs commit: preview parses + validates every row and writes
  NOTHING except the ImportJob record itself (status PENDING — the
  dry-run state), and only when at least one row is valid: a
  fully-invalid preview creates no job. Commit re-sends the same file
  and the server re-parses + re-validates it; the preview's verdict is
  never trusted for the write. The file is rejected on commit unless
  its SHA-256 matches the hash stored at preview (same name and row
  count is not enough — an edited value would otherwise commit data
  the preview never showed). The job is claimed atomically
  (PENDING → PROCESSING in one conditional update) so two concurrent
  commits cannot both run.
- Duplicates are ROW ERRORS, never silent overwrites and never silent
  skips — one rule, applied to existing records and to duplicates
  within the same file. Same email for users, same roll number for
  students, same subject code within a term, same enrolment. The
  duplicate check runs against ALL users of the college — every role,
  including soft-deleted accounts — because the DB unique is
  @@unique([collegeId, email]) regardless of role and a soft-deleted
  account still blocks its email at the DB level. Roll numbers have a
  per-college unique index as the backstop (migration
  `20261210100000_phase1_import_fixes`, with `contentHash`); roll
  numbers are nullable and Postgres treats NULLs as distinct, so
  users without one are unaffected.
- Matching is case-insensitive for codes and names (department and
  subject codes, term / section / batch names, emails, roll numbers):
  `comp` or `semester 6` resolves instead of erroring. Stored values
  keep their original case; only the comparison is lowered.
- References are resolved once, at validation, and the ids are
  carried into apply time — the import re-queries nothing per row
  (previously up to ~4 extra queries per row). A batch name that
  exists in more than one programme is a row error even when
  batchName was given, because the enrolment's batch cannot be picked
  between them; rename one of them before importing.
- Rows are applied one transaction per row: a whole-file transaction
  would roll back every good row because of one bad one. A row that
  fails at write time (e.g. a race duplicate) becomes a row error,
  never a crashed import.
- Imported users are created exactly like an admin invite: no password
  in the CSV, no auto-activation, no invented credentials. The account
  is invite-pending (`mustSetPassword`) and the activation email is
  sent with the same flow as /admin/invite; if the email fails, the
  row carries a warning and the admin can re-send the invite from the
  Invite page (which now re-sends to an account that never activated
  instead of failing on the duplicate email). Imported emails must be
  college-domain emails, same rule as invites.
- Structure is resolved, not created: departments, terms, sections and
  batches must already exist — the import resolves them by code/name
  and reports an unknown one as a row error. Creating structure is
  Phase 2 admin work. A subject's term must exist; an enrolment's
  section is disambiguated by batchName when the same section name
  exists in more than one batch.
- Templates use generic placeholder examples (`priya.sharma@example.edu`,
  `DEPT`, `Term 1`) — never demo-college data — and the import page
  tells the admin to replace the example row with their own data.
  The import page also says to import students and subjects before
  enrolments, and that error reports live only on the page (past jobs
  show counts only).
- Limits: CSV only, 5 MB max, 1000 rows max per file. The limits and
  the import-type list live in one shared module
  (`src/lib/imports/report.ts`) so the form copy, the file checks and
  the template route cannot drift from each other.
- Error report: built in the browser from the preview/commit result
  (row number + the row's original values + the error per row) — the
  uploaded CSV is never stored, and `ImportJob.errorReportKey` is left
  null in Phase 1 by design. Past jobs show counts only. The report
  adds `row` and `error` columns, which the parser accepts and
  ignores, so a downloaded report can be fixed and re-uploaded as-is.
- Audit: one `CSV_IMPORT` AuditLog entry per completed import (who,
  college, type, counts). An audit failure is logged and tolerated —
  it never flips a successful import to FAILED.
- Security fix (review round, 2026-12-10): `createInvitedUser` and
  `sendInviteEmail` used to be exported from the `'use server'` file
  `src/lib/actions/auth.ts`, where every export is a live callable
  endpoint with no session/role/college check — any signed-in student
  could have minted accounts. They now live in the plain
  `import 'server-only'` module `src/lib/invite.ts`, which does no
  auth checks of its own (every caller already verified COLLEGE_ADMIN)
  and returns only id/email/role, never the password hash. The invite
  re-send path also no longer throws when email is unconfigured: the
  send is caught, and the `USER_INVITED` audit entry is written only
  after a successful send (same for the create path).
- Migration `20261210100000_phase1_import_fixes`: `ImportJob.contentHash`
  (nullable) + per-college unique index on `User.rollNumber`. The
  schema's `ImportType` enum already covers all four types and
  `ImportStatus` already has PENDING (the dry-run state).

## Phase 1 T5 review fixes (2026-12-10)

- **Super-admin isolation hole (spec review, fixed):** `getStudentForViewer`
  used to drop the college filter entirely when the viewer's `collegeId`
  was null (`...(ctx.collegeId ? { collegeId } : {})`), so the seeded
  platform super-admin (`platform@collegecompanion.app`, no college)
  could read ANY student's record via `GET /api/students/[id]` once 2FA
  was set up — violating the permissions matrix ("Super-Admin never sees
  student academic data except through logged, time-boxed impersonation
  for support"). Fixed: a college-less viewer now reads no student
  records (`getStudentForViewer` returns null when `collegeId` is null),
  and the college filter in the query is unconditional. `canAccessStudent`
  already gated on the caller having a college; the query is what
  enforces the match.
- **Seeded super-admin account (demo-only):** the seed creates
  `platform@collegecompanion.app` with a credential account using the
  shared demo password. It exists so the super-admin role can be
  exercised in staging; it must never be used in production, and the
  demo password must be rotated before any real use (same rule as the
  other seeded demo accounts).
- **Error contract finished (standards review):** the student and auth
  actions now honour the documented `{ ok, message }` contract on every
  path — post-auth bodies are wrapped in try/catch (auth checks stay
  outside, so redirects and role rejections still propagate), and
  post-commit audit/notification steps are best-effort (logged, never
  flipping a landed write into a failure). Client handlers use the
  shared `runAction` helper so a throw becomes an error toast instead
  of a stuck spinner or silent no-op; the two forms reset loading in
  `finally`.
- **DRY cleanups:** `requireCollegeAdmin()` (role + college, null when
  the admin has no college); shared `fileFrom` (`src/lib/form-data.ts`),
  shared `ActionResult` type and `bestEffort` (`src/lib/action-result.ts`),
  `paginate()` and `parseEnumParam()` (`src/lib/student-data.ts`),
  `studentNoticeReason()` next to `StudentOnlyNotice`; dead
  `getAttendanceThreshold` deleted; `noteTypeFromMime` unified on
  `mimeFromFileName`; `isAttended`/`gradePoints` no longer exported.
- **Crash screen, second instance:** `/admin/invite` showed the generic
  error boundary to non-admins, the same defect PR #10 fixed for
  `/admin/import` — it now renders the polite `AdminOnlyNotice`.

## Phase 2 F1 — Faculty attendance marking (2026-12-10)

- Routes `/faculty`, `/faculty/attendance`, `/faculty/attendance/new`,
  `/faculty/attendance/[sessionId]`, behind `requireRole(['FACULTY',
'HOD'])` + `getFacultyScope(ctx)` (`src/lib/faculty-data.ts`,
  mirroring `getStudentScope`). Student pages are unchanged.
- **Scope:** FACULTY sees their own `FacultyAssignment` rows for the
  active term. HoD sees their department's assignments (view-only for
  other faculty's sessions) plus their own assignments, if any. A
  faculty member with a scope but no assignments gets the dashboard
  empty state ("No classes assigned yet"), not an error.
- **Settings:** `attendanceEditWindowHours` (default 48) and
  `attendanceLockHours` (default 168) in `College.settings`
  (Zod-typed, same module as the Phase 1 keys). The lock is absolute:
  no admin override; disputes are resolved from the audit log. When
  the lock is shorter than the window, the lock wins.
- **Marking:** sheet lists every ACTIVE-enrolled student PRESENT by
  default; exceptions are tapped to ABSENT / LATE / EXCUSED. Submit
  creates the session + all records in one transaction; `markedById`
  is the caller. A missing row for a roster student is filled in as
  PRESENT server-side (the documented default), never refused.
- **Duplicate guard:** same subject + section + date + start time as
  an existing non-deleted session is refused with "That lecture
  already has a session." Enforced in the action (the schema has no
  unique on sessions); the new page also links to the existing
  session instead of offering a second sheet.
- **Editing:** only the marking faculty member, only inside the edit
  window, reason required (min 3 chars). After the window: "The edit
  window for this session has closed." After the lock: "This session is
  locked — attendance can no longer be changed." Deleting follows the
  same rule as editing (marker, inside the window); sessions and
  records are soft-deleted together, never hard-deleted.
- **Audit:** `ATTENDANCE_MARKED` (session + counts),
  `ATTENDANCE_EDITED` (one per changed record, previous value +
  reason), `ATTENDANCE_SESSION_DELETED` (previous counts). `writeAudit`
  gained an optional `previousValue` parameter for these entries; all
  existing callers are unaffected.
- **Dates:** wall-clock UTC throughout — a lecture's date is the
  YYYY-MM-DD part of its `heldAt` ISO string and its start time the
  HH:MM part, matching how the seed and the student pages treat
  `heldAt`. "Today" is the server's calendar day. The lecture list
  covers 7 days back through the end of the current week (the 7-day
  look-back matches the default 168h lock), plus any marked sessions
  outside that window. Mark links carry `?slotId=…&date=…` so a
  past-this-week occurrence opens the right date (a slot alone would
  only identify next week's occurrence); a `?date` whose weekday does
  not match the slot is ignored. The session detail formats the edit
  window end from the ISO string's parts, never converting zones, so
  it shows the stored wall-clock time.
- **Shell/nav:** the sidebar is role-aware — faculty/HoD see the
  faculty nav (Dashboard, Attendance) and the sidebar card shows
  department + class/student counts; the Attendance badge is today's
  lectures still to mark. `/faculty` was added to the proxy's
  protected prefixes. The `StudentOnlyNotice` "not-student" copy was
  updated (faculty tools now exist). Admin/super-admin nav is
  unchanged (admin nav arrives with A1).
- **Seed:** one HoD user added for the demo college
  (`hod@vesit.edu.in`, Dr. Kavita Deshmukh, department COMP, HOD role
  only, no faculty assignments). No other seed user changes; no schema
  changes, no migration.

## Known risks (accepted, 2026-12-09)

- **Session tokens are stored unhashed in Postgres.** Better Auth's Prisma
  adapter stores its session token as a high-entropy random value and looks
  it up on every request; hashing it would break the library. This deviates
  from the Phase 0 rule "raw tokens are never stored", and the deviation is
  recorded here rather than buried in a code comment.
  Mitigations: database sessions (not JWTs); 7-day expiry with refresh
  after 1 day of activity; password change revokes other sessions; an
  explicit "sign out everywhere" control revokes all sessions; session rows
  live only in our own Neon Postgres behind its access controls; session
  cookies are httpOnly. Accepted because the library requires it — there is
  no supported hashed-token mode.
