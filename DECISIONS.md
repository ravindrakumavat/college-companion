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

## Phase 2, F2 — Faculty assignments (2026-12-10)

- **Lifecycle:** draft → published → closed. Create/edit/grade/
  publish/close/release all need the exact (subject, section) pair in
  the caller's ownKeys; HoD sees department assignments view-only
  (plus marks CSV export) and may not write for another faculty
  member. A published assignment freezes title, subject, section and
  total marks; description and due date stay editable (a due-date
  change notifies every enrolled student). Rubric, allowLate and
  resubmissionAllowed are frozen too — beyond the spec's letter,
  deliberately: the rubric is the marking criteria and must not
  change after students start, and the late/resubmission policy is
  part of the published contract. Closing stops new submissions;
  grading continues. No assignment delete in this slice.
- **Grading:** marks (0–totalMarks, validated server-side) + optional
  letter (O / A+ / A / B / C / D / E / P / F) + feedback. At least one
  of marks/letter is required. Marks may be fractional (halves are
  real grading); the marks/totalMarks ratio feeds GPA the same way.
  Marks need the assignment to have total marks; without them it is letter-only. One grade per
  submission (`@@unique([submissionId])`); an unreleased grade is
  updated in place (`GRADE_SAVED`, previous value recorded), a
  released grade is edited only as a correction (`GRADE_CORRECTED`,
  stays released, students see the new value with no special flag).
  A grade soft-deleted by a resubmission is resurrected by the next
  save (the upsert sets `deletedAt: null`) — the old marks were for
  the superseded file, so no previous value is recorded for that save.
- **Release:** bulk per assignment, one atomic updateMany setting
  `released = true` on the unreleased, not-soft-deleted grades only
  (the deletedAt guard stops a grade soft-deleted by a resubmission
  mid-release from being released and later resurrected as released);
  one `GRADE_RELEASED` audit entry per assignment listing the grade ids;
  each graded student is notified (type GRADE). Releasing with zero
  graded submissions is refused ("Nothing to release yet.").
- **Attached files:** the File model has no assignmentId column and
  Phase 2 adds no schema changes, so the linkage is the storage key:
  assignment attachments upload to
  `college-<id>/assignments/<assignmentId>/<uuid>/<name>` and a file
  belongs to the assignment exactly when its storage key starts with
  that prefix (see `assignmentFileKeyPrefix` /
  `assignmentIdFromStorageKey` in files/storage.ts). The assignment id
  is minted up front (crypto.randomUUID) so the key can be built
  before the create transaction; the File row is created inside the
  transaction, so a failed save leaves only an orphaned blob, never
  an orphaned row (the Phase 1 pattern). Same 10 MB / note-type
  limits as notes, same per-college quota, same UNSCANNED labelling.
  Files are SECTION-visible, so enrolled students of the section can
  download them through the existing /api/files/[id] route once the
  assignment is published. If a File.assignmentId column is ever
  added, the prefix becomes redundant, not wrong.
- **HoD downloads:** the shared /api/files/[id] route grants
  SECTION/SUBJECT downloads through the _student_ scope only, so an
  HoD viewing another faculty member's assignment sees the attached
  file names but no download link (the route would 403). Owners and
  enrolled students get links. College admins hit the same 403 on
  files they do not own (they are not students). Widening the route
  for staff viewers is deferred — it changes a shared permission
  check; revisit when staff file access is next touched (e.g. A1).
- **Due dates:** the form's `datetime-local` value is parsed as a UTC
  wall-clock date (same convention as F1's heldAtFor and the seed),
  so a 23:59 deadline stays 23:59 wherever the server runs.
- **Audit:** `ASSIGNMENT_CREATED`, `ASSIGNMENT_PUBLISHED`,
  `ASSIGNMENT_CLOSED` (title/subject/due date in newValue, per the
  spec); `ASSIGNMENT_UPDATED` for description/due-date/file edits —
  the spec does not name an update action, but every sensitive staff
  action must be audited, so edits write one with previous/new values.
  `GRADE_SAVED`, `GRADE_RELEASED` (one entry per assignment, grade
  ids listed), `GRADE_CORRECTED`.
- **Students:** the released-grade payload now carries marks +
  totalMarks (released only — unreleased grades stay invisible and
  never count toward GPA, per Phase 1) and the assignment's rubric
  and attached files, shown in the assignment detail dialog. The
  Phase 1 visibility rule (PUBLISHED + enrolled) is unchanged.
- **Marks CSV:** GET /api/faculty/assignments/[id]/marks.csv, one row
  per submission (name, roll, submitted at, late, marks, total marks,
  letter, feedback, released), Papa.unparse escaping, UTF-8 BOM for
  Excel. Faculty export their own assignments, HoD their
  department's, college admins their college's. No submissions means
  headers only, not an error. Admin export has no UI yet — no admin
  assignment list exists in A1, so it stays unwired; reports (A6)
  will surface exports.
- **No seed changes, no schema changes, no migration** in this slice.

## Phase 2, A1 — Admin structure CRUD + admin dashboard (2026-12-11)

- **Live defect, fixed 2026-12-11 (PR #26): `/admin` crashed on every
  load.** Vercel logs showed digest 3654070207, "Functions cannot be
  passed directly to Client Components" — the server component
  `AdminDashboardView` passed lucide icon _component types_
  (`icon={GraduationCap}`) as props to `StatCard`, a `'use client'`
  component. Component types are not serializable across the
  server→client boundary; React Flight rejects them at render time
  and the whole page falls into the error boundary. Every other
  `StatCard` caller is a client component, so only `/admin` crashed.
  Fix: `StatCard` now takes `icon: ReactNode` — a rendered element —
  and all 49 call sites pass `<Icon className="h-5 w-5" />` (the size
  `StatCard` used to apply itself). Rule going forward: never pass a
  component type as a prop into a client component from a server
  component; pass a rendered element instead. (Next.js docs:
  "Props passed to Client Components need to be serializable".)

- **Routes:** `/admin` (dashboard) and `/admin/structure` (one page,
  one section per entity — departments, programmes, batches,
  sections, terms, subjects, faculty assignments), behind
  `requireAuth()` + `getAdminScope(ctx)` (new `src/lib/admin-data.ts`,
  mirroring `getStudentScope` / `getFacultyScope`). Admin-only pages
  render `AdminOnlyNotice`, never the error boundary.
- **Scope:** `requireCollegeAdmin()` on every action. HoD sees the
  structure page read-only for their department (no edit controls);
  terms are college-wide, so HoD sees all terms read-only. An HoD
  with no department assigned sees empty lists and a note, never the
  whole college. Super-admin belongs to no college and gets no scope
  here — S1 impersonation is the only way in, and it is not built
  yet. A user holding both admin and faculty roles sees the admin
  nav (the broader scope wins); faculty pages stay reachable by URL.
- **Shell/nav:** the sidebar is role-aware — admins get the admin nav
  (Dashboard, Structure, Import, Invite) and the card shows the
  college name; HoD gets the faculty nav plus a read-only Structure
  item (`hodNav`). The fallback shell card line changed from "Staff
  tools arrive in Phase 2" to "No college scope" (admin tools now
  exist — the fallback only covers college-less users).
- **Dashboard:** students / faculty / subjects-in-active-term counts,
  active term + college status, subscription (plan, status, period
  end, student limit), unassigned complaints (OPEN + no assignee,
  latest 5), recent imports (latest 5 jobs), storage used vs quota
  (same placeholder-key exclusion as the quota check).
- **CRUD:** Zod on every input; codes upper-cased and trimmed, names
  trimmed; term dates validated start < end (terms may overlap in
  dates — only the active flag is exclusive) and must be real calendar
  dates (Feb 30 is rejected — the day must round-trip); batch years
  validated (end > start); subject colour limited to the six seed
  colours for new or changed colours, except that an update accepts
  the row's stored colour (grandfathered — a CSV-imported colour
  saves without picking a new one; no NEW arbitrary colour can be
  introduced). Duplicate codes/names are checked case-insensitively
  before the DB unique fires ("A department with code COMP already
  exists."), with a P2002 backstop mapping to the same message for
  the two-admins-at-once race.
- **Delete safeguards:** every delete re-checks dependents
  server-side and refuses with the counts in the message ("Cannot
  delete — 6 subjects and 42 enrolments depend on this term."), no
  force-delete. The delete dialog shows the same counts up front and
  disables Delete while anything depends on the row. Counts are
  LIVE-only: soft-deleted attendance sessions, assignments, notes
  and users do not block a delete (they are gone everywhere else in
  the app). Dependent kinds counted: department (programmes, subjects,
  users), programme (batches), batch (sections, enrolments), section
  (enrolments, faculty assignments, attendance sessions, assignments,
  timetable slots, files), term (subjects, enrolments, faculty
  assignments, attendance sessions, assignments, timetable slots),
  subject (enrolments, faculty assignments, attendance sessions,
  assignments, notes, timetable slots). Section files are counted
  because a SECTION note has no section id of its own — only its file
  does — so without the count the note would survive the section
  delete while its file 403s for students. Subject delete needs no
  file count: note files are blocked by the notes count and assignment
  files by the assignments count; submission files are PRIVATE with
  subjectId only and belong to an assignment, which is counted. The
  one orphan case is a soft-deleted note's file, which survives a
  subject delete with its subject link cleared — invisible, owner-only.
  Dependents are checked before the active-term guard, so an active
  term with dependents names the dependents; an active term with no
  dependents is still refused ("Activate another term first.").
- **Hard delete is allowed for structure rows** (they have no dispute
  value); attendance, grades and complaints are never hard-deleted,
  and their Restrict relations already block the dangerous cases.
- **Terms:** activating a term deactivates the current active term in
  the same transaction, so the partial unique index never fires as a
  user-visible error. Audit `TERM_ACTIVATED` carries the deactivated
  term id in newValue (null when there was none).
- **Faculty assignments:** create requires the faculty member to hold
  the FACULTY role at this college (active, not deleted) and the
  subject/section/term to belong to this college; the subject must
  belong to the chosen term. Duplicate → "Already assigned." (with a
  P2002 backstop for the two-admins-at-once race). Delete removes the
  row only — attendance/grading history already created stays
  (markedById/gradedById are SetNull). There is no edit form for
  assignments: changing one is delete + recreate.
- **Audit:** `STRUCTURE_CREATED` / `STRUCTURE_UPDATED` /
  `STRUCTURE_DELETED` (entity type = the model, previous/new values
  with the changed fields only; a no-change edit returns "Nothing
  changed." and writes no row), `TERM_ACTIVATED`, `FACULTY_ASSIGNED`
  / `FACULTY_UNASSIGNED`.
- **Structure lists are not paginated.** Departments, programmes,
  batches, sections and terms are handfuls by nature; subjects and
  faculty assignments get server-side search (`q`) but render in
  full. If a college outgrows that, pagination arrives with the list
  that needs it.
- **HoD/admin file downloads still 403** on the shared /api/files
  route (the F2 deferral stands — the A1 spec does not cover staff
  file access, so the route was not widened here).
- **Announcement targets are plain ids.** Deleting a
  term/subject/section/department leaves announcements pointing at
  dead ids. Benign today — `getAnnouncementsForStudent` just stops
  matching them, no crash. Resolve targets defensively when the
  announcement UI is next touched.
- **No seed changes, no schema changes, no migration** in this slice.

## Phase 2, F4 — Faculty class view (2026-12-10)

- **Routes:** `/faculty/classes` (the caller's assigned classes, with
  enrolment count, average attendance and ungraded-submission count)
  and `/faculty/classes/[subjectId]/[sectionId]` (one class: roster,
  per-student attendance % vs the college threshold with the at-risk
  flag, per-assignment submission status, links into F1 marking and
  F2 grading). Read-only — no writes in this slice, no audit entries.
  Behind `requireRole(['FACULTY', 'HOD'])` + `getFacultyScope(ctx)`;
  a class outside the caller's scope returns the polite notice.
- **Scope:** exact (subject, section) pairs from `getFacultyScope`
  (`assignmentPairs`) — never the cross product of the two id lists.
  HoD sees department classes view-only (plus their own classes, if
  any); only the assigned faculty member gets the Mark button.
- **Average attendance:** overall attended / total across the ACTIVE
  roster's records for the class (same `countAttendance` / `pct`
  definition as the student page — PRESENT + LATE attended, EXCUSED
  excluded), not a mean of per-student percentages. "—" when no
  session has been marked yet. Class aggregates (at-risk count,
  average) are computed over the whole roster, so the header does not
  change when the caller flips roster pages.
- **At-risk:** strictly below the college threshold, and only when the
  student has any counted sessions at all (a student with no sessions
  yet is not flagged).
- **Submission status:** 'graded' covers released or not — the faculty
  view shows unreleased grades with their marks/letter and a
  Released / Not released marker (students never see them until
  release). No grade + submission is 'submitted' or 'late' by its
  isLate flag; no submission past the due date is 'missing'; no
  submission before the due date is 'not-submitted' (the spec's three
  states do not cover work that is not due yet). Published + closed
  assignments are shown — a closed assignment was published, and its
  submissions and grades are still the class's work; drafts are
  excluded (students cannot see or submit them).
- **Pagination:** roster paginated server-side, 20 per page, roll
  number order, same page-clamp rule as Phase 1 (`?page=999` renders
  the last page). The clamp is inlined in faculty-data.ts for the
  same import-cycle reason as F2's list.

## Phase 2, F3 — Faculty notes + announcements (2026-12-10)

- **Routes:** `/faculty/notes` (own published notes + upload) and
  `/faculty/announcements` (own announcements + compose), behind
  `requireRole(['FACULTY', 'HOD'])` + `getFacultyScope(ctx)`. Faculty
  nav gains Notes + Announcements. Student pages are unchanged: notes
  appear on the student notes page under the existing visibility
  rules; announcements appear on the student dashboard (pinned first,
  then newest) and as notifications.
- **Admin announcements gap, fixed 2026-12-11 (PR #30):** the
  `postAnnouncement` action always supported college admins posting
  COLLEGE scope (and pinning), but the page gated FACULTY/HOD only,
  so an admin had no way to post — found in A5 live verification.
  The page now admits COLLEGE_ADMIN: an admin-only caller gets the
  same view with no classes, college scope as the only/default
  target, and pinning; admin nav gains Announcements. Server-side
  rules unchanged.
- **notifyScope() (`src/lib/notifications.ts`) is the scope →
  recipients resolver for this slice's announcement and note
  notifications.** SECTION → students enrolled in that section
  in the active term (narrowed to the exact (subject, section) pair
  when a subjectId is given — that is how a class note notifies only
  its own students); SUBJECT → students enrolled in that subject;
  DEPARTMENT → every active user of the department; COLLEGE → every
  active user of the college. The author is never notified of their
  own post. With no active term, enrolment scopes resolve to nobody,
  never everybody. Actions in this slice never scatter recipient
  queries of their own. (The "only resolver" claim is scoped to this
  slice, not the whole codebase: pre-existing code still resolves
  recipients inline in two places — `notifyCollegeAdmins` in
  `notifications.ts` and the deletion-request admin query in
  `actions/auth.ts`.)
- **Notes:** faculty upload only for their own classes (ownKeys — an
  HoD who does not teach a class may not publish notes for it),
  visibility SECTION / SUBJECT / COLLEGE / PRIVATE, same 10 MB /
  note-type limits, quota check and UNSCANNED labelling as the
  student upload (shared `noteTypeFromMime`, now in files/storage.ts
  so the two uploads cannot drift). SECTION notes set the File row's
  sectionId to the chosen class; SUBJECT/COLLEGE notes leave it null.
  A new note notifies students in its scope (type SYSTEM — there is
  no NOTE notification type); PRIVATE notes notify nobody. The F3
  spec never mentions notifying on note upload — kept anyway, because
  it follows the locked "notifications from real events" rule, and a
  COLLEGE-visibility note notifying every active user (including
  staff) follows the spec's COLLEGE resolution ("every active user of
  the college"). Delete by the owner or a college admin only;
  soft-deletes Note + File rows and removes the blob best-effort (the
  Phase 1 pattern).
- **Notes listing fix (F2 fix-round flag, fixed here):** the student
  notes list used to filter SECTION notes by `sectionId` alone, so a
  student in (CSC601, A) + (CSC602, B) could SEE a CSC601/B note
  listed (downloading it was already blocked by the /api/files
  exact-pair check). The listing now filters by exact (subject,
  section) pairs from `enrolmentPairs`. SUBJECT notes stay
  subject-wide by design.
- **Announcements:** faculty post to a class (SECTION — the pair is
  verified, though the model stores only the section id) or a subject
  (SUBJECT, one of their subjects); HoD may also post to their
  department (DEPARTMENT) and pin; admins post to the whole college
  (COLLEGE) and may pin — the action lives in the same module, the
  admin UI arrives with A1/A5. `pinned` from a plain faculty member
  is refused server-side (the form never offers it). Posting notifies
  recipients via notifyScope() (type ANNOUNCEMENT). Announcements
  are soft-deleted; the notifications they generated stay.
  DECISION (review): HoD class/subject announcements check
  department ∪ own scope (the SECTION/SUBJECT branches check
  `scope.assignments` / `scope.subjectIds`, which for HoD is
  department ∪ own), not own-only like notes upload and F1/F2 writes
  — this matches the spec's permission rules as written ("one of
  their sections", with HoD scope being department ∪ own). The HoD
  already has the DEPARTMENT channel for department-wide messages;
  posting to a department class is the same scope the spec grants.
  Class (SECTION) announcements notify and show to the whole
  section: the spec's Behaviour text says SECTION → students enrolled
  in that section (active term), and the Announcement model stores
  only the section id, so the student view side is section-wide by
  design too. Exact-pair narrowing applies to notes (where the file
  carries the subject) but not to announcements — passing subjectId
  to narrow notifications would make notifications and visibility
  disagree.
- **Student announcement view fix:** `getAnnouncementsForStudent`
  had no `deletedAt: null` filter, so a soft-deleted announcement
  still showed on the student dashboard. Fixed in this slice.
- **Known, not fixed here:** the student timetable (and the
  dashboard's next-exam lookup) still filter slots by `sectionId`
  alone (`student-data.ts` getTimetableData + dashboard examSlots) —
  the same cross-product class as the notes listing. It belongs with
  the timetable work (A3), not with notes.
- **No seed changes, no schema changes, no migration** in this slice.

## Phase 2, A2 — Admin user management (2026-12-10)

- **Live defect, fixed 2026-12-11 (PR #27): the per-user Actions menu
  items did nothing.** All six items (Re-send invite, Deactivate,
  Reactivate, Reset password, Sign out everywhere, Manage roles) used
  `onSelect` — Radix UI's menu API. This app's dropdown is Base UI
  (`@base-ui/react/menu`), whose `Menu.Item` activates via `onClick`.
  `onSelect` is also a valid DOM/React HTML attribute (text-selection
  event), so TypeScript accepted it and the handler silently never
  fired: clicking an item closed the menu with no dialog, toast or
  state change. Fix: `onSelect` → `onClick` on all six items in
  `admin-users-view.tsx` (the only `onSelect` usages in the codebase).
  Rule going forward: Base UI menu items take `onClick`; `onSelect`
  belongs to Radix and will compile but never run here.
- **Live defects, fixed 2026-12-11 (PR #28): select labels + success
  toasts.** (1) Base UI `Select` triggers showed raw values (cuids)
  instead of labels wherever the root lacked an `items` prop — the
  promote form showed term IDs, and the same pattern affected 28
  selects across structure forms, timetable builder, promote form,
  roles dialog, grade sheet, assignment form, audit filters and
  tenant detail. Fix: pass `items` (value → label, exactly matching
  the item text) on every select whose value differs from its label;
  section/batch options now carry the department code
  ("A · 2021-2025 · COMP" vs "… · IT") so same-named sections in
  different departments are distinguishable. Rule going forward:
  every ID-valued Base UI Select gets `items`. (2) The user actions
  (deactivate/reactivate/reset/sign-out/resend) and role grant/revoke
  showed no success toast — `runAction` only toasts errors, and these
  callers' `onSuccess` only refreshed, swallowing the result message
  including the honest "reset email could not be sent" warning. Fix:
  `toast.success(result.message)` in both callers, matching every
  other caller in the app.
- **Live defect, fixed 2026-12-11 (PR #29): access reset claimed
  "Password-reset email sent" with no email service configured.**
  `resetUserAccess` detected email failure by catching a throw from
  `auth.api.requestPasswordReset`, but Better Auth deliberately never
  throws there (it must not reveal whether an account exists), so the
  send failure inside `sendAuthEmail` was swallowed and the admin was
  told the email went out. Fix: `isEmailConfigured()` in
  `src/lib/email.ts`; the action checks it first and returns the
  honest "reset email could not be sent — no email service is
  configured" warning (audit `emailSent: false`) when unconfigured.
  Invite paths were not affected — `sendVerificationEmail` propagates
  the throw (Phase 1 import warnings proved it live).

- **Routes:** `/admin/users` (list + promotion form). College admins manage every user of their college; HoD sees their department read-only (no actions); anyone else gets the polite `AdminOnlyNotice`. Extends `/admin/invite` and CSV import unchanged.
- **Files created in this slice (rebase note):** `src/lib/admin-data.ts` and `src/lib/actions/admin.ts` have the SAME names as A1's files on the `phase-2/a1-structure` branch (A1's hold getAdminScope and 21 structure actions). A2 was written against main, which has no admin helpers yet — the two files must be merged at rebase time, not overwritten. A2 also touched `src/lib/nav.ts` (adminNav), `src/lib/student-data.ts` (ShellData.isAdmin), `src/components/shell/app-sidebar.tsx` (admin nav pick), and `src/components/shared/admin-only-notice.tsx` (optional description/body props; import page unchanged).
- **Actions:** `deactivateUser` / `reactivateUser` (toggle isActive; deactivation revokes sessions in the same transaction; records are never deleted), `resetUserAccess` (revokes sessions, then sends the reset email — the security action is never held hostage by email), `revokeUserSessions` (sign out everywhere), `resendInvite` (pending accounts only), `grantRole` / `revokeRole`, `promoteStudents`. All require `requireCollegeAdmin()` outside the try; every target lookup is college-scoped (cross-college reads as "User not found").
- **Session revocation for another user is a direct Prisma delete** (`prisma.session.deleteMany({ where: { userId } })`). Better Auth's `revokeUserSessions` lives in the admin plugin, which this app does not enable — enabling it would also expose banUser / impersonateUser / setRole endpoints, and S1 designs impersonation separately with its own strict rules. Deleting the row is exactly what better-auth's own revoke does, and the dead cookie then fails `loadSession` the same way. Sign-in for deactivated users is already blocked by the `hooks.before` check (403 ACCOUNT_DEACTIVATED).
- **Guards:** cannot deactivate self; cannot deactivate or un-admin the last COLLEGE_ADMIN; cannot grant or revoke SUPER_ADMIN (not in the grantable enum — a forged SUPER_ADMIN value is refused with a plain message). Revoking your OWN College Admin role while other admins exist is allowed (spec-literal — the guard list does not forbid it); the roles dialog warns the admin they will lose admin access immediately.
- **Reset access:** `auth.api.requestPasswordReset({ body: { email, redirectTo: '/reset-password' } })` — the same flow as forgot-password. Without RESEND_API_KEY the send throws in production: the action still returns ok with an honest warning ("signed out everywhere, but the reset email could not be sent"). Pending (mustSetPassword) accounts cannot be reset — re-send the invite instead.
- **Promotion:** source term → target term, section or whole batch. ACTIVE enrolments only, matched by subject code; same section and batch (both are college-level, so the ids are valid in the target term). Already-enrolled rows are skipped and reported; subjects with no same-code match are listed as unmapped. Refused when nothing is mappable ("No matching subjects in the target term — create them first."). One `STUDENTS_PROMOTED` audit entry (entityType Term, entityId target term) with counts + unmapped codes; NOT an ImportJob. Promotion follows the spec literally on ACTIVE enrolments — a deactivated student's enrolment is copied too (promotion is about enrolment continuity; the account still cannot sign in until reactivated).
- **Audit:** `USER_DEACTIVATED` / `USER_REACTIVATED` (previous isActive), `ROLE_GRANTED` / `ROLE_REVOKED` (with role), `ACCESS_RESET` (sessionsRevoked + emailSent), `SESSIONS_REVOKED`, `STUDENTS_PROMOTED` (source/target term, counts, skipped, unmapped). All post-commit audit writes are `bestEffort`.
- **Admin nav:** `adminNav` (Users, Invite, Import) shown when `shell.isAdmin`; a user with both admin and faculty roles gets the admin nav. Sidebar card shows "Admin console" for admins.
- **No seed changes, no schema changes, no migration** in this slice.

## Phase 2, A3 — Timetable builder (2026-12-11)

- **Schema change (one of the two allowed in Phase 2):**
  `TimetableSlot.published Boolean @default(true)`, migration
  `20261211020000_a3_timetable_published`. The default backfills
  `true`, so seeded and existing slots stay visible. A staging run is
  needed after merge (migration, no seed change).
- **Builder:** `/admin/timetable` — COLLEGE_ADMIN only for writes;
  HoD views their department's timetable read-only (same page, no
  write controls). Section picker + Mon–Sat day list (not a
  multi-section grid — the demo college has one section and a grid
  would hide the per-slot actions); exam panel and holidays on the
  same page. Slot form: day, start/end (half-hour Selects, 07:00–
  21:00), section, subject (optional — a subject-less slot needs a
  title), faculty (defaults to the assigned teacher; picking someone
  new creates the missing `FacultyAssignment` row in the same save,
  per the spec, and the audit entry notes it), room (datalist of
  rooms already in use), type, exam flag.
- **Conflicts:** same section / faculty / room + same day + strictly
  overlapping times. Back-to-back (end == start) is not a conflict.
  Refused with the clashing slot named
  ("Clashes with System Programming, A, Mon 09:00–10:00,
  Room 301."). Shared `timesOverlap` in `src/lib/timetable.ts`.
  Only published slots conflict: an unpublished slot is a cancelled
  lecture and occupies no room, teacher, or section, so it blocks
  nothing — an admin can create a replacement in its place without
  deleting it first. Re-publishing runs the same check against live
  slots (excluding itself) and is refused when it would clash.
  Check-then-create race: the conflict check runs before the
  transaction, so two concurrent creates could both pass — the same
  accepted pattern as F1's duplicate-session guard; no DB unique
  can express overlap.
- **Publish/unpublish:** per-slot toggle. Unpublishing a slot whose
  lecture already has a held attendance session is refused
  ("Attendance was already marked for this lecture."). Publishing a
  slot that would clash with a live slot is refused with the clash
  named. Held means a
  non-deleted session for the same subject + section + term whose
  heldAt falls on the slot's weekday at the slot's start time (UTC
  wall-clock, same as F1). Deleting a slot is a hard delete — a slot
  is a plan, not a record; held sessions are unaffected.
- **Student visibility (the cross-product fix):** student timetable
  and dashboard next-exam now filter by exact (subject, section)
  enrolment pairs + `published: true` via the shared
  `studentSlotWhere` helper (`src/lib/timetable.ts`) — a student in
  (CSC601, A) + (CSC602, B) no longer sees CSC601/B slots. Titled,
  subject-less slots match on their section alone. The `.ics` export
  reads `getTimetableData`, so it inherits both fixes (published
  filter + exact pairs + holiday EXDATE, unchanged).
- **Faculty visibility:** the faculty dashboard still lists
  unpublished slots for today, marked with an "Unpublished" badge
  and no Mark button (per the spec); the marking lecture list, the
  "lectures to mark" badge count, and the `?slotId=` new-session
  flow all exclude unpublished slots — a cancelled lecture has
  nothing to mark, and the server action refuses an unpublished slot
  outright ("That lecture was cancelled."), so a forged slot id
  cannot mark one. The marking list and badge count share the
  `publishedSlotWhere` helper (`src/lib/timetable.ts`) instead of
  repeating the filter inline.
- **Holidays:** edited on the same page from
  `College.settings.holidays` (add/remove date + name); duplicate
  dates refused. Holiday dates are shown as "No classes <date>" chips
  on their weekday's day card and in the holidays panel; the `.ics`
  export already skips them (Phase 1 rule, unchanged).
- **Admin nav:** `adminNav` starts here with the Timetable item; A1
  adds Dashboard/Structure/Import/Invite at rebase time. The sidebar
  shows it for college admins (new `isAdmin`/`isHod` shell flags;
  admin home is `/admin/timetable` until A1's `/admin` dashboard
  lands). A3's admin scope lives in its own
  `src/lib/admin-timetable.ts` (built on main before A1/A2 merged);
  the parent reconciles the admin layers at rebase time.
- **Audit:** `TIMETABLE_SLOT_CREATED/UPDATED/DELETED` (day/time/
  section/subject/room in the values),
  `TIMETABLE_SLOT_PUBLISHED/UNPUBLISHED`,
  `HOLIDAY_ADDED/HOLIDAY_REMOVED` (date + name). All post-commit
  `bestEffort`.
- **No seed changes, no other schema changes** in this slice.

## Phase 2, A4 — Complaint operations (2026-12-10)

- **Settings keys:** `complaintSlaHours` (per-category hours, defaults
  HOSTEL 72 / ACADEMIC 48 / INFRASTRUCTURE 72 / MESS 48 / OTHER 72)
  and `complaintCategoriesEnabled` (default all five) in
  `College.settings`, Zod-typed with defaults. A4 adds the keys and
  enforces them; A5 adds the admin UI to edit them. The five-value
  `ComplaintCategory` enum stays fixed.
- **SLA:** one spelling, `complaintSlaDueAt` in college-settings.ts —
  createdAt + the category's SLA hours. `fileComplaint` sets
  `slaDueAt` at filing; Phase 1 rows (null) are backfilled when staff
  first open them in a queue, with an AuditLog row
  `COMPLAINT_SLA_BACKFILLED` noting the backfill. Until stored, every
  display and overdue check computes the same value from createdAt +
  settings, so a pre-A4 complaint is never "undue" for lack of a
  stored date. Filing under a disabled category is refused with
  "That category is not open for complaints right now."; the student
  file form only offers enabled categories. If all five categories
  were disabled the form would be empty and the server would still
  refuse correctly (safe but degenerate) — A5's settings UI must
  therefore enforce at least one enabled category (A4 fix round).
- **Scope:** admin queue is the whole college; faculty queue is
  complaints assigned to the caller, or (HoD) complaints whose raiser
  is in the HoD's department (department via the raiser's
  `departmentId` — complaints carry no department of their own).
  The faculty queue resolves its scope from the caller (college +
  HoD department, `getFacultyComplaintScope`) with NO active term
  required — complaints have no term, so a term gap must not cut
  faculty/HoD off from the queue (A4 fix round). `loadComplaintForStaff`
  is the one scope check for actions: `canView` / `canAct` (admin,
  HoD of the raiser's department, or assignee) / `canAssign` (admin
  or HoD of the raiser's department). A plain faculty member who is
  not the assignee sees nothing.
- **Student visibility of the assignment (A4 fix round, coordinator
  decision):** the assignee's NAME stays visible to the student —
  Phase 1 transparency, useful for knowing who is handling the
  complaint, and the spec says the student /complaints page is
  unchanged. The exit test means the student sees no assignment
  ACTION (no assign control) and no internal notes — the name itself
  (detail header and the ASSIGNED history row) is the transparency,
  not a leak.
- **Status workflow:** OPEN → IN_PROGRESS → RESOLVED → CLOSED, plus
  RESOLVED → IN_PROGRESS (reopen). Nothing else is allowed — OPEN
  cannot jump to RESOLVED, CLOSED is terminal — and a refused
  transition names the allowed ones. History actions: RESOLVED /
  CLOSED / REOPENED use their dedicated enum values; the plain
  OPEN → IN_PROGRESS step is STATUS_CHANGED.
- **Priority:** changeable by the same staff who may change status.
  Recorded as a ComplaintHistory row with action STATUS_CHANGED and
  note "Priority changed to X" — the enum has no PRIORITY_CHANGED
  and adding one is a schema change this slice does not need. The
  note prefix is the mapping; a later reader should not mistake it
  for a status change.
- **Escalation:** no cron in Phase 2. Evaluated when a staff queue is
  loaded (best-effort, never breaking the page). An overdue OPEN /
  IN_PROGRESS complaint has its priority raised to HIGH on first
  detection, with one history row (STATUS_CHANGED, note starting
  "Escalated:") and one `COMPLAINT_ESCALATED` AuditLog row, and
  college admins + the raiser's department HoD are notified once
  (type COMPLAINT). "Once" is enforced by the escalation history row,
  re-checked inside the transaction; the residual race under
  read-committed isolation can only duplicate a notification, never
  a wrong state. The sweep is college-wide BY DESIGN: any staff queue
  load evaluates every overdue complaint in the college, including
  ones outside the viewing faculty member's scope — there is no cron
  in Phase 2, so the queue load IS the sweep. It loads every OPEN /
  IN_PROGRESS complaint on every queue load; fine at Phase 2 scale,
  revisit if the queue grows. The `COMPLAINT_ESCALATED` audit row
  records the resulting priority ('HIGH') AND `previousPriority`, so
  a reader can tell whether the escalation actually raised it (A4
  fix round — the old row always claimed HIGH even when the
  complaint was already HIGH). A computed `slaDueAt` stored by the
  escalation path gets the same `COMPLAINT_SLA_BACKFILLED` audit row
  as the queue backfill (A4 fix round); the queue backfill's update
  is guarded on `slaDueAt` still being null so two concurrent loads
  cannot both audit the same row — a residual race between the two
  paths can still duplicate a backfill audit row, never a wrong
  state.
- **Replies vs audit:** staff replies (student-visible) and internal
  notes are ComplaintHistory rows, not AuditLog rows — replies are
  content, not access changes. Staff may add internal notes to a
  RESOLVED / CLOSED complaint, but a student-visible reply to one is
  refused. Notifications: the ASSIGNEE is notified on assignment;
  the RAISER is notified on a student-visible staff reply and on
  RESOLVED / CLOSED only (A4 fix round — the earlier record wrongly
  said the raiser is notified on assignment). Internal notes never
  reach the student thread — not just the body (the Phase 1 reply
  query filters `isInternal = false`) but the history marker too:
  `getComplaintsData` excludes the `REPLY_ADDED` / "Internal note
  added" row server-side, so the student never sees an internal
  note's existence, author or timing (A4 fix round). Escalation
  notes ("Escalated: ...") and priority-change notes ("Priority
  changed to ...") DO stay in the student thread (coordinator
  decision): they carry no staff-only content — status and priority
  are already student-visible — and hiding them would strip useful
  timeline context.
- **Admin nav:** A4 adds the Complaints item to `adminNav` (union
  after A1/A2/A3: Dashboard, Structure, Users, Complaints, Timetable,
  Import, Invite) and Complaints to the faculty nav. The admin home
  is `/admin` (A1's dashboard) — A4's `/admin/complaints` home was
  superseded at rebase. Sidebar precedence is admin > HoD > faculty;
  a user holding both admin and faculty roles gets the admin nav,
  with faculty pages still reachable by URL.
- **No seed changes, no schema changes, no migration** in this slice.

## Phase 2, A5 — Admin settings panel (2026-12-11)

- **Routes:** `/admin/settings` (admin editable, HoD read-only, everyone else `AdminOnlyNotice` with settings wording — the notice takes `description`/`body` props, same API as A1's branch). The existing `/settings` page stays the personal settings page for every role. Term dates are NOT edited here: the Terms section shows the active term and links to `/admin/structure` (A1's page; the link lands with A1).
- **Settings keys added** (`College.settings`, Zod-typed in `college-settings.ts`, no schema changes, no migration): `notificationDefaults` (`events` map of five booleans, `quietHours` `{start,end} | null` defaulting to null, `digest` default false) and `resubmissionMaxCount` (default 0 = unlimited while the assignment's `resubmissionAllowed` flag is on; the flag still governs whether resubmission is allowed at all — the resubmit flow does not enforce a cap in this slice; the spec defines the key only). The A4 keys (`complaintSlaHours`, `complaintCategoriesEnabled`) are defined ONCE, in A4's definition on main (A5's branch had copied them verbatim for its UI; the rebase kept the single A4 definition and its helpers).
- **Notification gating:** `notify()` / `notifyCollegeAdmins()` / `notifyScope()` / `notifyCollegeHods()` take an optional `event` key; when the event is switched off in settings, no row is created. The settings read is React-`cache()`d per request, so a publish loop notifying a whole class still reads settings once. Call sites: assignment publish + due-date change → `assignmentPosted`, grade release → `gradeReleased`, complaint filed + reply → `complaintUpdated`, F3 announcement posts → `announcement` (via `notifyScope`, whose `event` param was added at the A5 rebase, as was `notifyCollegeHods`'s). A4's assign, resolve/close, staff-reply and escalation (admins + HoD) notifications pass `complaintUpdated` — wired at the A5 rebase. NOT gated: the submission receipt a student gets for their own submission (a receipt, not an event in the map), F3 note notifications (type SYSTEM, no map event) and the account-deletion request notification (type SYSTEM, direct createMany in `actions/auth.ts`), and types with no event in the map (SYSTEM, EXAM, ATTENDANCE). `attendanceAtRisk` has no call site in Phase 2 (no at-risk notifications are generated).
- **At-risk preview:** the panel shows the at-risk count for the typed threshold, derived client-side from a per-student minimum-subject-pct list loaded by `getAdminSettingsData` (three bounded queries over the active term — enrolments, sessions, one groupBy; only ACTIVE-enrolled students count; pct uses the shared `attendance.ts` maths, so the preview can never disagree with the student pages). HoD preview is department-scoped; admin is college-wide. No active term → no preview (a zero would be a lie).
- **At-least-one-category guard (A4 fix-round item):** the settings save refuses an empty enabled-categories set (server, Zod `.min(1)`), and the form disables switching off the last enabled category.
- **Audit:** `SETTINGS_CHANGED` (entity `College`), `previousValue`/`newValue` carry only the changed keys, dotted paths for nested leaves (`complaintSlaHours.ACADEMIC`, `notificationDefaults.events.gradeReleased`). One save = one entry. A save with no changes writes nothing and answers "Nothing changed." Settings are merged into the RAW stored JSON key by key — writing back the parsed-with-defaults object would pin every default into the blob.
- **Logo:** Blob upload, per-college key `college-<id>/branding/logo-<uuid>` (no original filename), PNG/JPEG/WebP, 10 MB, via the shared storage abstraction (`StorageKind 'branding'`). The logo is a `College.logoUrl` pathname, NOT a `File` row: it is college branding, not a user file, so it does not count toward the per-college file quota and never appears in file lists. Served through `GET /api/college/logo` (any signed-in user of the college; redirects to a 5-minute signed URL, same pattern as `/api/files/[id]`). The old blob is deleted best-effort only after the new logo is stored. The sidebar shows the logo when set (falling back to the graduation-cap icon) and the college NAME from the College row (verified: the sidebar previously hardcoded "College Companion"). Storage-not-configured refuses the logo upload honestly; the rest of the save is not attempted.
- **Primary colour:** applied as a CSS variable (`--primary`, `--sidebar-primary`) on the app-shell wrapper by the layout, so accent elements that already use the primary token pick it up. It does not retheme the whole app. The form only sends a colour when the admin touched the picker (a `primaryColorTouched` flag): an untouched picker showing the theme default must not pin a colour on the first save and pollute the audit log. Reset clears the stored colour back to the theme default.
- **Grading scale:** select with the single option `CGPA_10` plus a note that more scales arrive in Phase 4; the server refuses any other value. Computation keeps the Mumbai University 10-point mapping.
- **Quiet hours / digest:** stored now, take effect when email/push land in Phase 3; they change nothing in-app in Phase 2 (stated on the form, not hidden). Quiet hours are both-or-neither (empty on both sides = none).
- **Nav / shell:** `adminNav` (Import, Invite, Settings — A1/A2/A3/A4 extend it at rebase) and `hodNav` (faculty nav + read-only Settings). `ShellData` gains `isAdmin`, `isHod`, `collegeName`, `collegeLogoUrl` (the `/api/college/logo` route, never the raw key), `primaryColor`. Admin home is `/admin/settings` until A1's `/admin` dashboard lands.
- **No seed changes, no schema changes, no migration** in this slice. No staging run needed.

## Phase 2, A6 — Admin reports (2026-12-11)

- **Scope:** `getReportsScope` in `src/lib/admin-reports.ts` (A6's own
  admin helper — the other slices keep their own helpers
  (`admin-data.ts` / `admin-timetable.ts` / `complaints.ts` /
  `admin-settings.ts`); the A6 rebase reconciled only the shared
  nav / shell / settings files, not the admin layers). College admin sees the
  whole college; HoD sees their department (subjects for
  attendance/assignments, the raiser's department for complaints) with
  a note on the page saying so. A caller holding both roles is treated
  as an admin. Students and faculty never reach the module — the page
  and the export route refuse them first.
- **Reports:** one page `/admin/reports`, three sections. Attendance:
  per subject + section (enrolled, sessions held, class-level avg
  attendance %, at-risk count). Complaints: per category (filed,
  resolved, closed, median/mean resolution hours, overdue). Assignments:
  per published/closed assignment (enrolled, submitted, late, graded,
  released, avg marks over released grades only). Drafts are excluded
  from the assignment report; CLOSED assignments stay.
- **Aggregation:** server-side group-by in the query. Attendance
  per-student grouping is one raw SQL GROUP BY
  (`$queryRaw` + `Prisma.sql` + `Prisma.join`) because Prisma's
  groupBy cannot group by a relation's columns (session.subjectId);
  only grouped counts cross into JS — no raw record is loaded. This
  is the first `$queryRaw` in the codebase; it is used only here.
- **Attendance % definition:** the class rate is attended records /
  counted records across the whole class (PRESENT + LATE over PRESENT
  - ABSENT + LATE, EXCUSED excluded, per `attendance.ts`) — not the
    mean of the students' percentages, so a late joiner does not skew
    it. At-risk is per student, strictly below threshold, same rule.
- **Resolution time:** createdAt → first history row with
  `toStatus = RESOLVED` and `action != FILED`. The FILED exclusion
  matters: the seed writes the complaint's final status into the
  FILED row's toStatus, so a seeded RESOLVED complaint's FILED row
  already says RESOLVED at createdAt and would fake a zero-hour
  resolution. A complaint closed without ever being resolved counts
  as closed, not resolved, and is outside the median/mean.
- **Overdue:** resolved after the SLA due time, or still open past
  it. Due time is `slaDueAt` when set; for older complaints
  (Phase 1 left it null) it is `createdAt` + the category's SLA hours
  from `College.settings.complaintSlaHours` — the key is defined
  once by A4 (A5 owns the UI) and A6 reads it; A4 owns the
  filing-time computation and backfill, so for complaints filed
  after A4 the stored `slaDueAt` takes over and the fallback only
  matters for pre-A4 complaints whose `slaDueAt` is still null.
- **Complaint window:** the report filters by created date range,
  defaulting to the selected term so far (term start → today, or
  term end when earlier). A complaint filed in the window counts as
  resolved when it has a RESOLVED history row at all, even if the
  resolution falls after the window.
- **CSV export:** GET `/api/admin/reports?report=…` (one route, Zod
  enum on the report name), same loaders and the same column
  constants as the on-screen tables, Papa.unparse + UTF-8 BOM,
  filename carries a generated-at timestamp
  (`attendance-report-20261211-025030.csv`). Empty data exports
  headers only, not an error.
- **Audit:** `REPORT_EXPORTED` only, with report name + filters in
  `newValue` (entity `Report`). Viewing a report writes nothing.
- **Admin marks CSV:** the A1 note said reports would surface
  exports — the assignment completion table has a per-row "Marks CSV"
  link to the existing
  `/api/faculty/assignments/[id]/marks.csv` route, which already
  allows COLLEGE_ADMIN. No new route or permission was needed.
- **Nav:** Reports joins the full `adminNav` at the A6 rebase
  (Dashboard, Structure, Users, Complaints, Timetable, Reports,
  Settings, Import, Invite); `hodNav` gains a read-only Reports
  item. Admin home is `/admin` (A1's dashboard) — the A6 branch's
  `/admin/reports` admin home is obsolete. `ShellData`
  `isAdmin`/`isHod` come from A1/A2/A5; A6 adds nothing to the shell.
- **No seed changes, no schema changes, no migration** in this slice.
- **Fix round (2026-12-11, after spec + standards reviews):** the
  attendance raw SQL originally used snake_case column names
  (`subject_id`, `session_id`, …) that do not exist — the migration
  creates quoted camelCase columns (`"subjectId"`, `"sessionId"`,
  …), so the query would have thrown at runtime and 500'd the whole
  page. Fixed by quoting the real column names; verified against
  `20261209094547_init/migration.sql` lines 249-278. `$queryRaw` is
  unvalidated by lint/typecheck/build, so the SQL was re-read against
  the migration one final time before committing. An HoD with no
  department attached now fails closed (`getReportsScope` returns
  null; the page and the export route render a "no department
  attached" state) instead of falling through to college-wide data.
  A complaints export with no matching complaints is now headers
  only, not five zero rows. Screen and CSV headers now match
  word-for-word; the CSV merges subject code + name into one
  `Subject` column (`CSC601 — System Programming`) to match the
  screen's combined Subject cell, the screen being the reference for
  "same rows as the screen". The per-row Marks CSV link is hidden
  for HoD rows when the selected term is not the active term (the
  route 403s there); admins always see it. The export route now
  distinguishes unsigned (401) from signed-in-but-college-less or
  no-department (403 with an accurate message).
- **Overdue (decision, no code change):** a complaint closed without
  ever being resolved counts as overdue when closed after its SLA
  due time — it did breach its SLA, even though it was never marked
  resolved.
- **Complaints aggregation (deviation, recorded):** the per-category
  aggregation runs in memory over the window's complaints, not as a
  group-by in the query as the spec's data-model note asks. The
  median needs the value distribution, and the rows are small and
  window-bounded, so the deviation is accepted.
- **Rebase note:** a dual-role admin+student currently gets the
  student nav in the sidebar (`getShellData` student branch sets
  `isAdmin: false`) — nav-only, the reports page itself still admits
  them. A2's fix round already fixed the student branch on A2's
  branch; the morning rebase merges it. (A1's unmerged branch
  touching the same nav/shell files is reconciled by the parent at
  rebase, as noted above.)

## Phase 2, S1 — Platform super-admin console (2026-12-11)

- **Toast-killing navigations, fixed 2026-12-11 (PR #31):** live
  verification created a test college and saw no result message —
  the create-college form toasted the honest "activation email could
  not be sent" warning and immediately hard-navigated, killing the
  toast. Same pattern on suspend/reactivate/end-session-from-tenant
  (toast + `window.location.reload()`). Those now use
  `router.push`/`router.refresh()`; hard navigation remains only
  where the session cookie actually changes (impersonation
  start/end).
- **Staff notifications + support-access timezone, fixed
  2026-12-11 (PR #32):** the bell's "View all" dead-ended for staff
  — `/notifications` gated on student scope even though
  notifications are per-user and faculty/admins receive them
  (complaint assignments, support sessions). Staff now get their
  own list (no student announcements sidebar); the super-admin
  keeps the polite notice. The support-access table formatted
  times server-side without a zone and rendered UTC; pinned to
  Asia/Kolkata like the lockout message.
- **Scope:** SUPER_ADMIN only, `collegeId === null`, never
  impersonated. The super-admin has no direct access to any college's
  data — the T5 isolation fix stands (see below); the only way in is
  the logged, time-boxed impersonation. `/platform` and
  `/platform/colleges/*` / `/platform/audit` are guarded by
  `requireSuperAdmin` (actions) and a page-level check + polite
  notice (pages). A super-admin who lands on the student dashboard
  is redirected to `/platform`.
- **Schema change — the slice's one allowed change:** new model
  `ImpersonationSession` (migration
  `20261211031500_s1_impersonation`): college, super-admin, target
  user, the Better Auth session id it rides on (`sessionId`, unique),
  reason, started/expires/ended timestamps, `revokedById` (plain
  string — the ended-by detail lives on the IMPERSONATION_ENDED audit
  entry). **A staging run is needed after merge.**
- **No admin plugin:** better-auth's admin plugin is NOT registered.
  Its `impersonateUser` needs an `impersonatedBy` column on the
  sessions table (a schema change Phase 2 forbids) and exposes a whole
  admin API surface (ban, setRole, removeUser…). The manual swap
  mirrors the plugin's proven mechanics instead: create a Better Auth
  session for the target via `internalAdapter.createSession(targetId,
false, { expiresAt }, true)` (`overrideAll=true` so the expiresAt
  override wins over the 7-day default), create the
  `ImpersonationSession` row, swap the browser's session cookie, keep
  the super-admin's token in a signed httpOnly cookie
  (`cc.impersonator`) for restore.
- **Cookie signing:** session cookies are signed
  (`${value}.${base64(hmac-sha256(secret, value))}`) and `getSession`
  verifies via `getSignedCookie` — an unsigned value resolves to no
  session. Signing uses `makeSignature` from `better-auth/crypto` +
  `auth.$context.secret`; the cookie name/attributes come from
  `auth.$context.authCookies.sessionToken` (so the `__Secure-` prefix
  - secure flag apply in production, plain on localhost).
- **Session link:** the `ImpersonationSession` is linked by Better
  Auth session id, not by target user id — so the target's own
  concurrent sessions are never mistaken for impersonation. Every
  request costs one extra indexed lookup in `loadSession`. Ended or
  expired rows trigger a best-effort `endImpersonationSession(id,
'expiry', null)` and the session is treated as dead.
- **Expiry:** 30-minute maximum, non-renewable, duration chosen at
  start (10 / 15 / 30). Two mechanisms enforce it. (1) The Better
  Auth session row keeps the 30-minute expiry it was created with:
  the auth before hook sets better-auth's per-request
  `setShouldSkipSessionRefresh` whenever the session is an
  impersonation session, so the normal 7-day refresh never rewrites
  the row (verified against node_modules/better-auth internals —
  without the skip the refresh fires on the first getSession after
  the swap; the global `disableSessionRefresh` stays unset, so
  other users' sessions refresh normally). (2) The
  `ImpersonationSession` row check in `loadSession` rejects the
  session once past `expiresAt`, whatever the BA row says. Ending
  deletes the BA session row, so its token cannot be replayed.
- **Refuse, don't replace:** the spec's step 4 says "a new one ends
  the old one" but its Error states say starting while one is active
  is refused with the active one named — the error state wins. A
  second start is refused, naming the target and end time.
- **Two-factor gate:** starting requires the super-admin to have 2FA
  enabled (checked via `requiresTwoFactor`). A super-admin without
  2FA cannot impersonate — the support session inherits the target's
  trust, so the operator's identity must be second-factor proven.
- **Lock-out blocks (judgement calls, same class as the spec's
  explicit 2FA-disable block):** the better-auth before hook blocks
  the raw account-security endpoints for any session whose token was
  ever a support token — active, ended, or expired (403
  `IMPERSONATION_ACTIVE` while active, `IMPERSONATION_ENDED`
  after): `/revoke-sessions`, `/revoke-session`,
  `/revoke-other-sessions`, `/update-user`,
  `/two-factor/enable`, `/two-factor/generate-backup-codes`,
  `/two-factor/get-totp-uri`, plus `/two-factor/disable` and
  `/change-password` once the session has ended. The action-layer
  guards alone were bypassable via a direct call (e.g.
  `authClient.revokeSessions()` → `/revoke-sessions` deletes all of
  the target's sessions), so the hook is the enforcement point.
  Reads (`/get-session`, `/list-sessions`) and the sign-in /
  verification / reset flows pass through — a stale cookie must
  never brick re-login. `setInitialPassword`, `revokeAllSessions`
  and `inviteUser` (role-granting) are blocked in the actions. A
  support session must never be able to lock the real user out of
  their own account.
- **Sign-out during impersonation:** the auth after hook ends the
  `ImpersonationSession` row (ended by the target user, whose
  session signed out) so the tenant list stops showing it as
  active, and restores the super-admin's session via response
  headers — the restore has to travel as headers, because the
  next-cookies plugin re-applies sign-out's cookie-clear over
  Next's cookie store after the hook runs.
- **Banner:** server-rendered in the app layout from
  `ctx.impersonation` — never a client flag — full-width amber, above
  everything: who is being impersonated, who started it, when it ends,
  the reason, and an End button. End is a hard navigation (the
  session cookie changed; client state is stale).
- **Audit marker:** `writeAudit` takes an optional `impersonation`
  param merged into `newValue`; every in-session action carries it
  (23 call sites in auth/faculty/student actions; the import Ctx
  threads it too). The platform audit page renders the marker as an
  "impersonation" badge. `IMPERSONATION_STARTED` / `IMPERSONATION_ENDED`
  (endedBy: super-admin | target-user | expiry) are the session
  lifecycle entries.
- **Notification:** college admins are notified on start
  (`notifyCollegeAdmins`, type SYSTEM, message names the super-admin
  and target). Admins can see every session in their college at
  `/admin/support-access` (read-only); the target user can end their
  own session from Settings (their own sessions are untouched).
- **Suspend:** `COLLEGE_SUSPENDED` is a read-only state, not a delete.
  Sign-in is refused (403, "Your college's access is suspended —
  contact support."), live sessions are refused at `loadSession` and
  redirected to `/login?suspended=1` (the proxy exempts that flag the
  same way it exempts `session=expired`). Suspended users never see
  college data after suspension. Reactivation restores sign-in
  immediately; both transitions are audited. Starting an
  impersonation into a suspended college is refused, and a live
  impersonation session is rejected by `loadSession` once its college
  is suspended — support cannot help a suspended college at all
  (spec-silent; recorded so nobody expects otherwise).
- **Student limit:** counted as STUDENT-role rows in the college;
  deactivated students still hold a seat (a seat is a record, not an
  active login). Enforced at invite time (new student invites only —
  re-sends are not limited) and at CSV commit (the whole STUDENTS
  commit is refused when valid rows would pass the limit; the job goes
  back to PENDING, not FAILED, so the admin can retry after the limit
  is raised). Null limit = unlimited. The check is check-then-write
  with no transaction: concurrent invites/imports could overshoot
  the limit (advisory only, no DB constraint). Accepted limitation.
- **Tenant creation:** one action creates College (TRIAL) +
  Subscription (TRIALING, limits from the form) in one
  `$transaction`, then invites the first COLLEGE_ADMIN — the invite
  runs outside the transaction, with a compensating delete on
  failure (both deletes guarded, and the rollback verified: a
  surviving college burns the slug, so that failure names the slug
  and tells the admin to delete it before retrying). If the
  activation email fails (Resend unconfigured), the college still
  exists and the action returns ok with an honest warning — the
  admin cannot sign in until an invite is re-sent. **Known gap:**
  there is no super-admin "re-send admin invite" UI; a college
  created while email is down leaves its admin unable to sign in
  until an invite is re-sent (A2 has re-send for college admins
  only).
- **Concurrent impersonation starts:** two concurrent
  `startImpersonation` calls can both pass the active-session check
  (check-then-create, no DB constraint) — the second session is
  visible and endable; no data corruption. Accepted limitation; the
  UI disables the button while pending. A DB constraint would be a
  second migration.
- **AI plan fields:** the plan form has no `aiEnabled` /
  `aiDailyCap` inputs in this slice, so `updatePlan` preserves the
  stored values instead of reading them from the form (which
  clobbered them to false / 0 on every save). AI plan editing is a
  later slice.
- **Impersonator cookie name:** `cc.impersonator`, with the
  `__Secure-` prefix exactly when better-auth's own session cookie
  carries it (production / https) — derived from the session cookie
  name at the set and read sites, since a `__Secure-` cookie without
  the Secure attribute is rejected by browsers.
- **T5 isolation still holds:** `getStudentForViewer` still returns
  null when `ctx.collegeId` is null and `/api/students/[id]` still
  returns the permission error for a college-less viewer. Verified
  by reading the code after this slice's changes (no live re-check —
  live verification waits for the morning, like F2's).
- **No seed changes** in this slice.
- **Rebase onto main 59c7e54 (2026-12-11, S1 last):** nav/sidebar/shell
  merged as a union (adminNav all nine items, facultyNav with
  Classes/Notes/Announcements/Complaints, platformNav Tenants/Audit;
  sidebar precedence platform > admin > HoD > faculty > student;
  ShellData carries isAdmin/isHod/collegeName/collegeLogoUrl/
  primaryColor AND isPlatform). The impersonation audit-marker sweep
  covered every writeAudit site added by F3/A1/A2/A3/A4/A5/A6:
  F3 NOTE_PUBLISHED/NOTE_DELETED/ANNOUNCEMENT_POSTED/
  ANNOUNCEMENT_DELETED; A1+A2 via the two shared helpers
  (auditStructure, auditBestEffort); A3 all six timetable/holiday
  audits; A4 COMPLAINT_ASSIGNED/COMPLAINT_STATUS_CHANGED; A5
  SETTINGS_CHANGED; A6 REPORT_EXPORTED; A4 backfill
  (COMPLAINT_SLA_BACKFILLED) and escalation (COMPLAINT_ESCALATED)
  threaded from the queue pages through loadComplaintQueue. Two
  A4 actions had no audit entry at all, so the sweep added them
  (best-effort, with the marker): staff replies now write
  COMPLAINT_REPLIED, mirroring the student-side reply the fix round
  added, and priority changes now write COMPLAINT_PRIORITY_CHANGED —
  a history row alone attributes both to the target with no way to
  tell support did it. Platform-only actions (actions/platform.ts)
  need no marker: requireSuperAdmin throws on any impersonation
  session. Login audits (LOGIN_FAILED/ACCOUNT_LOCKED/LOGIN_SUCCESS)
  need none either: a login precedes any session, so it can never
  run inside one. IMPERSONATION_ENDED already carries the marker
  fields in its own newValue.

## Phase 3 — AI companion, notifications, integrations (2026-12-11)

Ravindra's locked constraints: do not block on keys or domain; Gemini
Flash-Lite free tier only, cost cap $0, hard caps 20 AI
requests/user/day + 200/college/day + per-college kill switch, never a
paid fallback; provider abstraction; retrieval-only answers from the
asker's own data; Resend free tier (log instead of send without a
key); web push via VAPID; no hardcoded domain; calendar .ics now; SSO
config hooks only. Slice order: C4 config/integrations → C1 AI → C2
email → C3 push. Full spec: `phase-3-spec.md` (outside the repo).

### C4 — Config & integrations foundation (no schema change)

- **APP_URL:** `src/lib/site.ts` resolves `SITE_URL` from
  `NEXT_PUBLIC_APP_URL`, then `APP_URL`, falling back to
  `https://college-companion-nine.vercel.app`; invalid/non-http values
  fall back too, trailing slashes are normalised. Sitemap, robots,
  root `metadataBase`, the marketing preview URL bar (`SITE_HOST`) and
  Better Auth's `baseURL` (production, when `BETTER_AUTH_URL` is
  unset) all derive from it. The `collegecompanion.app` placeholder is
  gone as a URL; `hello@collegecompanion.app` remains only as landing
  page contact copy. Attaching varsiq.in later = set the env vars.
- **SSO hooks, fail-closed.** Google/Microsoft `socialProviders` are
  registered only when both client id + secret env vars exist
  (`GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET`, optional
  `MICROSOFT_TENANT_ID` pin); the login page (now a server wrapper
  passing booleans to the client form) shows buttons only then. With
  no vars, nothing changes. When keys are plugged in:
  - `disableSignUp` + `disableImplicitSignUp`: an SSO identity whose
    email has no existing user is refused ("signup disabled",
    verified in better-auth 1.7.30 `link-account.mjs`) — SSO can
    never create an open-registration account or bypass college
    scoping; the account must already exist, created by an admin.
  - Implicit linking to an existing user requires the
    provider-verified email AND the local `emailVerified`
    (Better Auth defaults; `trustedProviders` deliberately left
    empty), so invite-pending accounts (`mustSetPassword`,
    `emailVerified: false`) cannot be claimed via SSO — activation
    via the invite link comes first.
    `requireEmailVerification: true` on both providers as a second
    gate.
  - The email-based before-hook checks cannot see the OAuth callback,
    so a `databaseHooks.session.create.before` guard refuses social
    sessions (returning false → "unable to create session", no session
    row) for deactivated accounts, invite-pending accounts, suspended
    colleges, emails existing at more than one college (the
    MULTIPLE_ACCOUNTS rule), and any user with TOTP enabled — the
    two-factor plugin only challenges credential sign-ins, so a
    social session would otherwise skip the second factor. TOTP users
    (all staff/admin by policy) therefore use password + code until
    an IdP MFA-claim check lands with a real tenant. Credential
    sign-in, 2FA verify and impersonation session creation are
    untouched (guard matches only `/callback/*` + `/sign-in/social`
    paths). Lockout stays password-only by design (SSO has no
    password to guess); `loadSession` still rejects deactivated /
    suspended sessions on every request as the second layer.
  - Known limitation, accepted for a config-hooks slice: no live SSO
    tenant exists to test against, so the callback path is verified
    by reading better-auth 1.7.30 source, not by a real sign-in.
    First real tenant must re-verify linking + the session guard
    end-to-end before staff rely on it.
- **Calendar subscribe feed:** `GET /api/timetable/feed/[token]`
  returns the identical .ics as the signed-in export (builder
  extracted to `src/lib/timetable-ics.ts`, shared by both). Token =
  `base64url(userId).base64url(HMAC-SHA256(BETTER_AUTH_SECRET,
"calendar-feed:<userId>:<nonce>"))`; the nonce lives in
  `User.notificationPrefs.calendarFeedNonce` (no schema change).
  Settings shows the URL with copy + regenerate for students;
  regeneration rotates the nonce (old URLs 404 immediately), is
  audit-logged (`CALENDAR_FEED_TOKEN_ROTATED`), and is refused during
  impersonation like other credential changes. Any invalid token —
  malformed, unknown user, bad signature, deactivated/invite-pending
  account, suspended college, no enrolment — is a uniform 404.
  `updateNotificationPrefs` now merges into the stored JSON instead
  of overwriting it (it would otherwise have wiped the nonce).
- **Import/export contract** documented in
  `docs/import-export-api.md` from the code: CSV templates + limits,
  preview/commit hash guard, report + marks CSV columns, .ics export
  - feed, session/role auth model. No public API keys exist.
- **`.env.example`** lists every Phase 3 variable with placeholders
  only. Note: `EMAIL_FROM` is the Phase 3 sender name while Phase 1
  code reads `RESEND_FROM_EMAIL`; both are documented, C2 unifies.

### C1 — AI companion core (schema: AiRequestLog)

- **Provider abstraction** (`src/lib/ai/provider.ts`): one
  `AiProvider` interface; Gemini Flash-Lite via plain `fetch` (no
  SDK), model from `GEMINI_MODEL` (default `gemini-flash-lite-latest`; `gemini-2.5-flash-lite` retired 2026-10-20, found live 2026-12-11),
  key from `GEMINI_API_KEY` server-side only, sent as the
  `x-goog-api-key` header (never in the URL, never logged, provider
  error bodies never echoed). 30s timeout, 800 max output tokens,
  temperature 0.2. No key → `UnavailableProvider`: the companion is
  disabled cleanly and the rest of the app is unaffected. HTTP 429
  is a typed `quota` error — the companion reports unavailable and
  **never falls back to a paid model** (cost cap $0).
- **Hard caps, counted from `AiRequestLog` before the provider
  call:** 20 requests/user/day and 200/college/day, Asia/Kolkata
  calendar day. `Subscription.aiDailyCap` (plan editor, schema max 200) may only lower the college cap. `Subscription.aiEnabled` is
  the per-college kill switch (default off; plan editor toggle).
  Attempts that reach the cap checks or the provider count toward
  the caps (a failing provider cannot be hammered); NO_KEY /
  KILL_SWITCH / UNAVAILABLE refusals do not burn quota, so enabling
  AI mid-day does not find allowances spent on refusals. Every
  attempt with a college writes a log row (status, model, tokens
  when reported, latency, feedback) — question/answer text is
  deliberately not stored.
- **Permission boundary in the data layer:**
  `buildCompanionContext(ctx)` takes only the signed-in user's
  AuthContext — no parameter can request another user's data. It
  reuses the own-data page loaders (attendance, assignments,
  timetable, complaints, notes metadata) plus released-grades-only
  GPA; class rank is excluded (derived from other students'
  grades). Staff get their own teaching summary. The system prompt
  forbids invented numbers, other-people answers, grade predictions
  as fact, and medical/counselling advice beyond signposting —
  but the boundary is the context, not the prompt.
- **Study-help honesty:** notes contribute titles/subjects only.
  The companion cannot read uploaded note files (binary); it can
  explain topics, summarise text pasted into the question
  (500-char limit), and suggest practice questions. File-content
  retrieval is out until a later phase.
- **Impersonation:** the companion refuses during support sessions
  (logged UNAVAILABLE) — a support session must not spend the
  college's AI quota or read AI answers as the user.
- **UI:** `/companion` page + the topbar sheet (the Phase 0
  keyword-mock sheet is replaced; its invented numbers are gone).
  Answers labelled AI-generated, thumbs-up/report per answer
  (own log row only), remaining-today indicator, honest unavailable
  states. Nav entry for student/faculty/HoD/admin, not super-admin.
  Status reads fail soft (layout runs on every page; a deploy
  before the staging migration shows "unavailable", never a crash).
- **Usage metering:** tenant detail shows requests today / 30 days,
  answered counts, requests per active student, tokens, cost $0
  (free tier). `updatePlan` now persists `aiEnabled`/`aiDailyCap`
  from the form (S1 preserved stored values because the form had no
  inputs; the audit entry already carried both fields).

### C2 — Email channel (schema: NotificationDelivery)

- **Sender:** Resend free tier via plain `fetch` (the `resend` SDK
  dependency is removed — spec rule: no SDK for Gemini/Resend).
  `RESEND_API_KEY` env only. Sender var unified: `EMAIL_FROM`
  canonical, Phase 1's `RESEND_FROM_EMAIL` still read as fallback,
  default Resend's shared `onboarding@resend.dev` until a domain is
  verified. Absolute links derive from `SITE_URL` (C4).
- **LOGGED honesty:** without a key, notification email is composed
  and logged, delivery status `LOGGED` — never claimed sent, never
  silently dropped, flows still work in staging. Auth email keeps
  the Phase 1 contract on top: production + no key throws so
  invite/reset callers warn (PR #29); development logs the link.
  Provider failures record only the HTTP status, never the error
  body or key.
- **Delivery log:** one `NotificationDelivery` row per channel
  decision per recipient — `SENT` / `LOGGED` / `FAILED` /
  `SUPPRESSED` (preference off, inactive account) / `QUEUED` (held
  for digest). `PUSH` channel value exists now so C3 needs no enum
  migration. Admins read the log at `/admin/notifications`
  (status/channel filters, paginated) — "I never got the email" is
  answerable with data. Channel failures never fail the triggering
  action (`bestEffort` dispatch after in-app rows land).
- **Who gets email:** event-keyed notifications only (the five A5
  events). No-event notifications — submission receipts, note
  publishes, support-session notices — stay in-app only and write
  no delivery row. College event toggles (A5) gate first: a
  switched-off event creates neither in-app nor delivery rows.
- **Preference defaults:** per-event email toggles in Settings,
  default ON for all five events (assignment posted, grade
  released, complaint updates, announcement, attendance at-risk).
  Stored merged in `User.notificationPrefs.email`; the Phase 1
  `dailySummary` field is now the digest opt-in with real
  behaviour. Malformed prefs JSON falls back to defaults.
- **Quiet hours / digest:** college quiet hours (Asia/Kolkata,
  may wrap midnight), user digest opt-in, or college digest mode
  (A5 `notificationDefaults.digest`) hold email as `QUEUED`. The
  daily digest cron (08:00 IST, `vercel.json` + `CRON_SECRET`
  bearer, fail-closed when unset) sends ONE grouped email per user
  and flips rows to their final status. The digest sends
  regardless of quiet hours — it is the release mechanism,
  otherwise the queue would never drain.
- **Cron reminders:** deadline reminders (published, due within
  24h, enrolled exact-pair, not submitted; college
  `assignmentPosted` toggle; preference event `assignmentPosted`)
  deduped forever per (user, assignment) via the delivery log.
  Attendance at-risk alerts (active term, subject % strictly below
  threshold; `attendanceAtRisk` toggle + preference) deduped per
  (user, subject, IST day). Both create in-app rows too, join the
  digest when the user is in digest mode, and skip suspended
  colleges. Safe to run twice: second run sends nothing new.
- **Auth emails logged:** invite/verify/reset write delivery rows
  (`auth:verification` / `auth:reset`) when the user has a college.
  Body is NOT stored — it carries the activation/reset link; title
  - status + reason answer "was it sent?" without keeping a live
    credential in the log.

### C3 — Web push (schema: PushSubscription; dep: web-push 4.0.0 exact)

- **Channel:** standard Web Push with VAPID, no paid push service.
  `web-push` pinned exactly at 4.0.0 (the one new dependency the
  spec allows; it ships no TS types, so `src/types/web-push.d.ts`
  declares the small surface used instead of adding
  `@types/web-push`). Keys from env only: `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Ravindra generates the pair
  himself (`npx web-push generate-vapid-keys`) and sets them in
  Vercel (Production + Preview), then redeploys — keys are never
  committed, hardcoded, or pasted in chat. Rotating keys invalidates
  existing subscriptions (browsers must re-enable in Settings).
- **Unconfigured = channel absent:** without keys (or with the
  `.env.example` placeholders) the Settings push section is hidden
  entirely and dispatch skips push writing no delivery rows — there
  is no decision to log when the channel does not exist. This
  differs from email's LOGGED honesty deliberately: email addresses
  exist for every user, push subscriptions do not.
- **Subscriptions:** one `PushSubscription` row per browser/device,
  endpoint globally unique — re-subscribing upserts, a browser that
  changes hands moves to the new user. Subscribe/unsubscribe are
  own-user Server Actions (Zod-validated subscription JSON, audited
  `PUSH_SUBSCRIBED` / `PUSH_UNSUBSCRIBED`, blocked during support
  sessions like calendar-feed rotation). Dead endpoints (push
  service 404/410) are deleted automatically on send.
- **Service worker:** `public/sw.js`, push + notificationclick
  only, no caching. Registered from Settings when the user taps
  Enable — never on page load, never an auto-prompt. The VAPID
  public key reaches the client as a server-component prop
  (Settings page is now a server wrapper around the client view);
  the private key never leaves the server.
- **Preferences:** per-event push toggles in Settings
  (`User.notificationPrefs.pushEvents`), defaults conservative
  because push buzzes a phone: ON for complaint updates and
  announcements, OFF for assignment posted, grade released and
  attendance at-risk (those still arrive in-app and by email). The
  Phase 1 master `push` switch is still honoured by dispatch;
  enabling a device clears a stored off, disabling a device does
  not set it (other devices keep working).
- **Quiet hours:** push during college quiet hours is SUPPRESSED
  with the reason logged — push is immediate-only and the daily
  email digest is the held-delivery mechanism; a push arriving
  hours late is noise. Digest mode / daily-summary opt-in do not
  affect push. Every other decision (preference off, no subscribed
  device, sent, failed) writes a `PUSH` delivery row like email.
- **Cron reminders** (deadline, attendance at-risk) dispatch push
  beside email; their dedupe queries now key on the EMAIL channel
  explicitly so push rows never count as the reminder having run.

## Phase 4, D2 — Security pass (2026-12-12)

Full posture in docs/security.md. Decisions:

- **Nonce CSP, enforcing** (not report-only): proxy mints a
  per-request nonce, `script-src 'self' 'nonce-…' 'strict-dynamic'`;
  root layout `connection()` forces dynamic rendering everywhere
  (landing/login lose static caching — accepted). `style-src`
  keeps `'unsafe-inline'` because React style attributes +
  framer-motion cannot be nonced. next-themes gets the nonce via
  prop (its inline theme script is otherwise blocked — caught in
  the local production check, all 32 login scripts nonced).
  Other headers (HSTS no-preload, frame DENY, nosniff, referrer,
  permissions, COOP) in next.config.ts for every route incl. API.
- **Auth rate limits overridden NAT-friendly:** Better Auth's
  production defaults (3 sign-ins/10s/IP) would lock out a college
  lab behind one NAT IP. Per-IP rules are generous flood guards
  (sign-in 300/60s, reset/verify 30/60s); per-account DB lockout
  remains the brute-force defence. In-memory storage (per
  instance) accepted; database storage needs a model + migration.
- **AI per-IP burst guard** 30/min/instance on top of DB caps.
- **Upload magic-byte verification** on every upload path
  (attachments, submissions, notes, logo); claimed type must match
  content; ZIP/OLE2 accepted as families. Malware scanning stays
  UNSCANNED-labelled plug-in.
- **Dependabot** weekly; `npm audit` could not run in the build
  environment (registry policy 403) — CI step documented in
  docs/security.md for Ravindra's workflow paste; client bundle
  grepped clean of secret values (only the BETTER_AUTH_SECRET
  _name_ appears, in Better Auth's env shim).

## Phase 4, D3 — Privacy & DPDP (2026-12-12)

- **Legal pages drafted, marked draft:** /privacy + /terms public
  (landing footer + login links), DPDP-first (college = Data
  Fiduciary, we = Processor), subprocessors named, Gemini free-tier
  seed/demo-only stated without overclaiming training use.
  Grievance contact env-driven (`SUPPORT_EMAIL`, placeholder until
  domain). DPA template, data register (every personal field +
  retention), breach plan in docs/legal/. Legal review external,
  before first paid contract.
- **DataRequest model** (migration 20261212193000): EXPORT rows
  record self-serve downloads already-FULFILLED and rate-limit to
  1/user/24h; DELETE rows PENDING until a same-college admin
  decides at /admin/data-requests. Super-admin cannot decide
  (tenant-scoped); self-decision blocked; impersonation blocked
  for request, decision and export.
- **Erasure = anonymisation:** fulfilment tombstones identity
  (deleted-<id>@deleted.invalid), clears contact/profile/prefs,
  deletes sessions/accounts/TOTP/push in one transaction,
  deactivates. Attendance/grades/complaints preserved
  unattributable (never-hard-delete). Old audit-only deletion
  request replaced by the tracked workflow.
- **Export own-data only:** profile/enrolments/attendance/
  released grades/submissions metadata/complaints (no internal
  notes)/prefs/requests as JSON; audited.
- **Retention cron** /api/cron/retention (CRON_SECRET, daily
  03:00 UTC): notifications + delivery logs 180d, AI logs 90d,
  audit logs 730d, expired sessions/verifications purged.
  Periods in RETENTION_DAYS (src/lib/privacy.ts), unit-tested.
  Academic tables never retention-purged.

## Phase 4, D4 — Reliability & DevOps (2026-12-12)

- **Health/status:** public `GET /api/health` (DB ping, 3s
  timeout, 200/503, commit+timestamp, no secrets/tenant data) and
  `/status` rendering the same live check — honest, no fake uptime
  history. Uptime alerting is a paste-in GitHub Actions cron or
  UptimeRobot free tier (docs/operations.md).
- **Monitoring plug-in:** Sentry via plain-fetch envelope
  (`src/lib/monitoring.ts`), no SDK dependency. `SENTRY_DSN` unset
  = no-op. Capture points: instrumentation `onRequestError`,
  `bestEffort` failures, digest/retention crons. Events carry
  message/stack/label/environment/commit only — never user or
  tenant data. Client-side capture deliberately deferred (needs
  public DSN + CSP connect-src change).
- **Backups:** `scripts/backup-db.sh` / `restore-db.sh`
  (pg_dump custom format; restore refuses prod-looking hosts,
  requires typed host confirmation). Weekly GitHub Actions dump
  artifact (30-day retention) documented for paste-in; restore
  drill into a scratch Neon branch documented step-by-step —
  first drill is Ravindra's (needs Neon access), exit criterion 2
  pending that record. Rollback = Vercel promote previous
  deployment; migrations forward-only.
- **A11y/perf:** skip-to-content link + main landmarks, search
  inputs + companion textarea labelled, app-segment loading
  skeleton. Bundle measured 3.2 MB total static assets, largest
  chunk 432 KB, no whole-library imports. Real-device Lighthouse
  - screen-reader pass still open (docs/a11y-perf.md).

## Phase 5, E1 — plans, billing, limits, lapse (2026-12-12)

- **Flat yearly pricing per college; students never pay**
  (Ravindra): Core ₹49,999/yr up to 1,000 students, Plus
  ₹99,999/yr up to 3,000, Pro ₹1,49,999/yr unlimited. Catalogue in
  `src/lib/plans.ts` only. Invoice = flat price + 18% GST
  (CGST/SGST intra-state, IGST inter-state/unknown; seller state
  env `SELLER_STATE`, default Maharashtra). Student count on an
  invoice is informational, never a multiplier.
- **Gate semantics:** TRIALING = full access (pilot evaluates
  everything); ACTIVE/PAST_DUE = plan gates; LAPSED/CANCELLED =
  read-only (writes refused server-side at key actions + banner,
  reads/exports keep working, never delete); no subscription row =
  legacy tenant, full access. Effective status derived from
  period end + graceDays (default 14) at read time — no cron flips
  rows. Gates: complaints/reports/email+push dispatch = Plus;
  AI companion (plus aiEnabled kill switch), SSO, calendar feed =
  Pro. Existing gated data stays readable after downgrade; only
  new gated activity stops (reports page itself is gated).
- **VESIT demo tenant** moved to PRO + aiEnabled in seed and in
  the E1 migration data-fix, so verification features never
  disappear under gates.
- **Invoices** `CC-YYYY-####` sequential per year; printable HTML
  GST invoice (browser print-to-PDF, no PDF dependency);
  `SELLER_GSTIN` env placeholder. Razorpay via fetch, no SDK;
  test keys plug in via env, missing = checkout disabled honestly,
  manual bank-transfer recording by super-admin uses the same
  idempotent paid→activate path as webhook/checkout verification.
  CSP gains checkout.razorpay.com (script/frame/connect) +
  api.razorpay.com (connect/frame) only.
- **Limits:** student cap enforced at invite/import (existing
  checkStudentLimit; cap now set from plan on payment, never
  shrunk), storage quota and AI caps unchanged.

## Phase 5, E2 — onboarding, demo, help (2026-12-12)

- **College signup is request + manual approval, never open
  registration.** Public `/request-access` writes a
  `CollegeSignupRequest` (honeypot + per-IP/email burst limits +
  one pending per email). Approval reuses the platform
  `createCollege` path (tenant + TRIALING subscription + first-admin
  invite) with pilot defaults PLUS / 1,000-student limit; rejection
  requires a reason. Students/faculty are only ever invited by
  their college admin.
- **Setup checklist derives from real data** (`/admin/setup` +
  dashboard card until complete): branding, terms, departments,
  faculty, students, published timetable, first attendance. No
  stored progress flags. Terms acceptance is a timestamp + admin id
  in college settings JSON (settings saves merge raw JSON, so it
  survives unrelated edits).
- **Demo college is a separate `isDemo` tenant** (slug
  `demo-college`, fake `@demo.example` users, shared builder in
  `src/lib/demo-college.ts` used by seed + platform reset). Reset
  is super-admin only, confirmation dialog, audited, and refused
  server-side for non-demo tenants (checked in the action and again
  in the wipe). Every delete is collegeId-scoped; demo login
  accounts are preserved so the demo password survives a reset;
  audit logs are kept. VESIT remains the verification tenant —
  never demo on a real college.
- **Help centre** `/help`: static role guides in
  `src/lib/help-content.ts`, client-side search, linked from
  landing footer and app secondary nav.

## Phase 5, E3 — white-labelling + companion small talk (2026-12-12)

- **Branding storage:** college name/logo/accent colour stay on
  College columns (A5); product name, support email,
  hide-powered-by and email-from live in `College.settings.branding`
  (settings JSON, no migration, per-field fail-soft parsing).
  Accent colour now also sets a contrast-derived foreground
  (white vs near-black by WCAG ratio) plus sidebar/ring twins —
  surfaces are never rethemed.
- **Powered-by:** hiding it is the Pro `white-label` feature.
  Trial = can hide (evaluates everything, consistent with all
  gates); legacy no-subscription = can hide; lapsed = footer
  returns. The plan is read live at render, so downgrades take
  effect without touching settings.
- **Subdomains are config-ready, inactive:** `TENANT_ROOT_DOMAIN`
  unset = zero behaviour change. When set, `slug.<root>` resolves
  the tenant for pre-login branding (login chrome, privacy/terms
  name/product/support/accent). Reserved labels never resolve;
  logo stays session-only (private Blob store). DNS/Vercel steps:
  `docs/white-label.md`.
- **Email-from per tenant** is used only when
  `branding.emailDomainVerified` is true. That flag is
  platform-super-admin-only (tenant page toggle, audited
  `EMAIL_DOMAIN_VERIFIED`); a college admin changing the address
  resets it. Unverified = global `EMAIL_FROM`/onboarding sender,
  so no tenant can spoof a domain. Notification/digest/auth
  emails carry the tenant product name + support inbox in the
  footer.
- **Companion small talk:** whole-message greetings/acks/thanks/
  byes ("ok", "hi", "thanks", "👍", Hinglish acks) get a canned
  one-liner — no provider call, no AiRequestLog row, no quota.
  Detection is strict (any real word → provider), so
  other-student/adversarial refusals are unchanged. Prompt also
  forbids full re-greetings by name.

## Phase 5, E4 — marketing site honesty pass (2026-12-12)

- **Landing is college-facing, original theme kept:** hero,
  shipped-features grid, pilot (one department, one term free),
  pricing teaser, security summary, FAQ, CTA to /request-access.
  Removed: the fake contact form (discarded input, promised a
  24-hour reply), `hello@collegecompanion.app` (unowned domain),
  "No setup required", student-signup framing, and the dashboard
  preview now carries a sample-data caption. No counts, ratings,
  logos or testimonials until a real pilot.
- **/pricing derives from plans.ts** via `src/lib/pricing.ts`
  (cards, comparison table, GST note) — marketing can never
  disagree with gates or invoices; derivation is unit-tested.
- **/security states gaps plainly:** tenant isolation, 2FA,
  CSP/headers, audit, DPDP roles, export/deletion, subprocessors,
  status link, disclosure contact (`SUPPORT_EMAIL`); explicitly
  no ISO/SOC 2, pen test + legal review before first paid
  contract.
- **One public chrome:** `public-shell.tsx` nav/footer link set
  shared by landing, pricing, security, help, request-access,
  privacy/terms (legal shell) and status. Sitemap lists public
  pages only; robots disallows app/API routes.

## Phase 6, F1+F2 — pilot preparation (2026-12-13)

- **Pilot/sales kit in `docs/pilot/`:** proposal (one department,
  one term, free; success metrics agreed in advance), sales kit
  (summary, flat pricing sheet, security/privacy FAQ from shipped
  facts only), support model (founder-keepable hours/severity
  targets), contract basics (draft, pending legal review),
  onboarding runbook (second college without heroics), pilot log
  template with permission-to-quote checklist. No invented
  customers/metrics/testimonials anywhere.
- **Feature-request log:** `FeatureRequest` model (collegeId
  nullable for platform-logged ideas, requestedBy free text so
  provenance survives account deletion). Platform UI groups by
  normalised title with distinct requesting-college count;
  college admins submit tenant-scoped from `/admin/feature-requests`.
  Submissions and status changes audited.
- **Pilot metrics** (`/platform/metrics`, pure helpers in
  `src/lib/pilot-metrics.ts`): adoption = scheduled published-slot
  occurrences (Mon–Sat, holidays excluded, last 30d) with a
  matching session / all scheduled; weekly active students =
  submission/complaint/companion/notification-read signals (7d);
  complaint median hours to first RESOLVED; feature requests per
  100 active users (30d) as a labelled proxy until support tickets
  exist. Empty denominator = "not enough data", never 0%.
- **PWA:** static `src/app/manifest.webmanifest` (standalone,
  theme #4f46e5), icons generated from `src/app/icon.svg`
  (192/512/maskable/apple-touch in `public/icons/`). Service
  worker extended: navigation network-first with static
  `/offline.html` fallback; **authenticated pages/data are never
  cached** — only the offline page + icon are precached. Push
  handlers unchanged. SW now registers on every page in
  production (registration ≠ push opt-in, which stays in
  Settings). Install guide added to the help centre.
- **Index review:** added user_roles(collegeId,role),
  enrolments(collegeId,sectionId),
  attendance_sessions(collegeId,heldAt),
  submissions(collegeId,studentId,submittedAt),
  timetable_slots(collegeId,facultyId,dayOfWeek),
  complaint_history(collegeId,action,createdAt),
  notifications(collegeId,userId,createdAt),
  audit_logs(actorId,createdAt); complaints status index widened
  to (collegeId,status,createdAt). No caching layer added —
  indexes first, measure during pilot.
- **Release checklist** in `docs/operations.md`: never ship a
  breaking change in a college's exam week.

## Sentinel theme + motion + mobile (2026-12-15)

- Ravindra approved a new theme from a live demo, replacing the
  original glassy purple look: soft off-white canvas, white cards,
  hairline borders, ink primary, pastel stat-card tints, quiet
  sidebar (grey active pill), Inter. Dark mode kept with calm
  neutral tokens. White-label accent still overrides primary.
- Motion is transform/opacity only: count-up counters (rAF, direct
  DOM writes), stagger-rise cards, chart line-draw, scaleX progress
  bars, 350ms page fade-slide, 150ms hovers. No backdrop-blur
  anywhere. prefers-reduced-motion disables animation.
- Mobile: bottom tab bar under 768px (role nav x3 + Companion +
  More drawer), safe-area insets, 44px targets, 2-col compact stat
  grids, tables scroll horizontally inside their container, no
  page-level horizontal scroll. Desktop sidebar never squeezed.
- Fixes (2026-12-15, live verification): default theme is light
  (system only when the user explicitly picks it; stored choice
  preserved); purple/violet categorical colours replaced with
  ink/pastel (chart sky, progress sky→emerald, event rose, lab
  teal, graded emerald, companion ink chip, logo ink; subject
  palette violet→teal with legacy rows mapped to teal); dashboard
  "pending" counts overdue too (overdue is the subset pill), no
  orphan trend label, skeleton loading + counters start at zero
  so no placeholder numbers flash; companion page is a viewport-
  height flex column so input + disclaimer never clip.

- Solid monochrome (2026-12-15, Ravindra): ALL colour removed —
  no pastel tints, coloured chips/pills/charts; ink/grey/white on
  off-white canvas, hierarchy from type weight/size/spacing and
  ink density. Fully opaque solid surfaces: zero backdrop-blur,
  zero gradients, zero translucent bg surfaces (modal scrim is a
  plain bg-black/50 overlay), flat shadow-sm max. Status meaning
  carried by text labels + solid/outline/grey pill differentiation.
  Destructive token is neutral ink. White-label accent mechanism
  kept (default ink; tenant-chosen accent still applies).
- Motion tokens: --ease-expo cubic-bezier(0.16,1,0.3,1) entrances,
  --ease-card (0.22,1,0.36,1), --ease-page (0.65,0,0.35,1) page
  transitions; press scale 0.98, hover 200ms, menus 200ms, dialog
  scale 0.98→1 250ms, sheet/drawer expo 300ms, cards 700ms stagger
  75ms, counters expo-out 900ms synced with ink chart draw.
  Sidebar active pill + mobile tab dot slide via framer-motion
  layoutId. RevealInView content visible without JS.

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
