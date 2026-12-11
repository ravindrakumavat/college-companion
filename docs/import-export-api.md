# Import / Export Contract

How data gets into and out of College Companion in bulk. This document
describes the contract as implemented (Phases 1–3); if code and doc ever
disagree, the code wins and the doc is the bug.

There is no public REST API and no API keys. Bulk import is a
two-step Server Action flow behind the admin UI; exports are
authenticated GET routes. Everything below is scoped to the caller's
college — there is no cross-college access, ever.

## Auth model

- **Session cookie.** Sign-in (college email + password, optional
  Google/Microsoft SSO when configured) creates a database session;
  the browser holds an httpOnly cookie. Every API route and Server
  Action re-verifies the session and loads roles fresh from the
  database — role or college changes take effect immediately.
- **Roles.** `STUDENT`, `FACULTY`, `HOD` (head of department),
  `COLLEGE_ADMIN`, `SUPER_ADMIN` (platform). Staff/admin roles require
  TOTP two-factor. Deactivated accounts and users of a suspended
  college cannot use the app.
- **Scoping.** Faculty access derives from their faculty assignments
  (exact subject + section pairs); HoD access is their department;
  college admin is their college; super-admin has no college data
  access except logged, time-boxed impersonation.
- **Errors.** Export routes return JSON `{ "error": "..." }` with
  401 (no session), 403 (wrong role/scope), 400 (bad parameters) or
  404 (not found / not yours where existence must not leak). Server
  Actions return `{ ok, message }` on every path.

## CSV import (college admin)

UI: `/admin/import`. Templates:
`GET /api/admin/import/template?type=STUDENTS|FACULTY|SUBJECTS|ENROLMENTS`
(college admins only; 403 otherwise, 400 for a missing/unknown type).
Each template is the header row plus one example row to replace.

Flow: **preview** (parse + validate every row, write nothing except the
import-job record) → **commit** (re-upload the identical file; the
server re-validates and applies valid rows, one transaction per row).
Commit is refused if the file's SHA-256 differs from the previewed
file, so what commits is exactly what was previewed.

Rules for every type:

- `.csv` only, max **5 MB**, max **1000 rows**.
- Headers must match the template exactly. Unknown columns are an
  error; missing required columns are an error. The two extra columns
  `row` and `error` (from a downloaded error report) are accepted and
  ignored, so a fixed error report can be re-uploaded as-is.
- Duplicates (against the database, including soft-deleted users, or
  within the file) are per-row errors — never silent overwrites.
- Structure is **resolved, not created**: departments, terms, sections
  and batches must already exist (admin Structure page); rows reference
  them by code/name.
- The result includes a downloadable **error report**: one line per
  failed row with its line number, original values and the error.
- Imported users are created like admin invites: no password in the
  CSV, activation email attempted, account exists even if the email
  fails (per-row warning). A STUDENTS commit that would exceed the
  college's plan student limit is refused whole
  ("Student limit reached for this plan.").

### Students — `name,email,rollNumber,phone,departmentCode`

Required: `name`, `email`, `rollNumber`, `departmentCode`
(`phone` optional). `departmentCode` must match an existing department
code in the college.

### Faculty — `name,email,phone,departmentCode`

Required: `name`, `email`, `departmentCode` (`phone` optional).

### Subjects — `code,name,departmentCode,termName,credits,color`

Required: `code`, `name`, `departmentCode`, `termName`
(`credits`, `color` optional). `termName` must match an existing term;
the same subject code may exist in different terms.

### Enrolments — `studentEmail,subjectCode,sectionName,batchName,termName`

Required: `studentEmail`, `subjectCode`, `sectionName`, `termName`
(`batchName` optional). The student, subject (in that term) and
section must already exist.

## CSV exports

All CSV exports are UTF-8 with a BOM (Excel-safe), headers identical to
the on-screen tables, and empty results export headers only — never an
error.

### Reports — `GET /api/admin/reports?report=attendance|complaints|assignments`

College admins (whole college) and HoDs (their department only).
Optional filters, same as the Reports page: `termId`, `subjectId`,
`from`, `to` (`YYYY-MM-DD`, complaints), `category`
(`HOSTEL|ACADEMIC|INFRASTRUCTURE|MESS|OTHER`). Filename:
`<report>-report-<YYYYMMDD-HHMMSS>.csv`. Every export is audit-logged
(`REPORT_EXPORTED` with report name and filters); viewing is not.

- **attendance** — `Subject, Section, Enrolled, Sessions held,
Avg attendance %, At-risk students` (per subject + section in the
  selected term; default the active term).
- **complaints** — `Category, Filed, Resolved, Closed,
Median resolution (hours), Mean resolution (hours), Overdue`
  (filed in the date range; default the selected term so far).
- **assignments** — `Assignment, Subject, Section, Status, Enrolled,
Submitted, Late, Graded, Released, Avg marks (released)`
  (published/closed assignments only; average over released grades).

### Marks — `GET /api/faculty/assignments/[id]/marks.csv`

One row per submission for one assignment. Faculty export their own
assignments, HoDs their department's, college admins their college's;
students get 403, unknown assignment 404, no session 401. Columns:
`Student name, Roll number, Submitted at, Late, Marks, Total marks,
Letter, Feedback, Released`. Includes unreleased grades
(`Released: No`) — this is a staff export. Filename:
`marks-<subject-code>-<assignment-id-prefix>.csv`.

## Calendar (.ics)

Both routes return the identical calendar, generated from the
student's real timetable: weekly recurring events until term end,
holidays as `EXDATE`, exam slots as one-off events, floating local
times.

- **Export** — `GET /api/timetable/ics` (signed-in student; 401 no
  session, 403 no enrolment). Downloads `timetable.ics`.
- **Subscribe feed** — `GET /api/timetable/feed/<token>` for calendar
  apps that poll a URL (Google/Outlook "add by URL"). No session: the
  token is the credential — an HMAC-signed value derived from the user
  id and a per-user nonce, shown in Settings with copy + regenerate.
  Regenerating rotates the nonce and every old URL immediately returns 404. Any invalid token (malformed, unknown, rotated, deactivated or
  suspended account) is a uniform 404. The feed grants read access to
  that one student's timetable only; it is not a session.

## What is not offered

No public API keys, webhooks, or bulk export of personal data beyond
the reports above. Attendance, grades and complaints are never
hard-deleted; corrections happen in the UI and are audit-logged.
