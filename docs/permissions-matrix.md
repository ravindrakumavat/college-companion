# Permissions Matrix — College Companion (Phase 0, locked)

## Sign-off

Approved by Ravindra Kumawat, 2026-12-09 — shared database with college_id isolation, five roles (Student, Faculty, HoD, College Admin, Super-Admin), college-email sign-in with admin invite only.

Roles: **Student (S)**, **Faculty (F)**, **Head of Department (H)**, **College Admin (A)**,
**Platform Super-Admin (P)**.

Legend: **●** allowed · **◐** view-only / limited · **—** denied.
"Own" means scoped to the signed-in user's own records / assignments / enrolment.
"Dept" means scoped to the HoD's department. "College" means scoped to the admin's
college (`college_id`). Super-Admin never sees student academic data except through
logged, time-boxed impersonation for support (visible to the college on request).

## Student-facing features

| Feature                                | S               | F                    | H               | A               | P                 | Notes                                                                                                                                                    |
| -------------------------------------- | --------------- | -------------------- | --------------- | --------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard — own data                   | ●               | ● own classes        | ◐ dept          | ◐ college       | ◐ platform health | All numbers computed live; no hardcoded GPA/rank                                                                                                         |
| Attendance — view own                  | ● own           | ◐ own classes        | ◐ dept          | ◐ college       | —                 | Per-subject % vs college threshold, "at risk" flag                                                                                                       |
| Attendance — mark                      | —               | ● assigned only      | —               | —               | —                 | Present by default, tap exceptions; late/absent states                                                                                                   |
| Attendance — edit after marking        | —               | ● in window + reason | ◐ view          | ◐ view          | —                 | Edit window + lock after configured period; old value kept in audit log                                                                                  |
| Assignments — view / submit            | ● own           | ● assigned           | ◐ dept          | ◐ college       | —                 | Deadline enforced, late flag per college rules, resubmission per policy                                                                                  |
| Assignments — create / grade / release | —               | ● assigned           | ◐ dept          | ◐ college       | —                 | Grades invisible to students until released; export marks CSV                                                                                            |
| Notes — view / download                | ● own section   | ● assigned           | ◐ dept          | ◐ college       | —                 | Search by title/subject; visibility by class/section                                                                                                     |
| Notes — upload / publish               | ● own           | ● assigned           | ◐ dept          | ●               | —                 | Delete by owner or admin                                                                                                                                 |
| Complaints — file / track / reply      | ● own           | ◐ assigned           | ◐ dept          | ● queue         | —                 | Student cannot change status or assign                                                                                                                   |
| Complaints — assign / status / SLA     | —               | ● assigned           | ● dept          | ●               | —                 | Open → in-progress → resolved → closed; internal notes vs student-visible replies; escalation for overdue                                                |
| Timetable — view                       | ● own           | ● own                | ◐ dept          | ◐ college       | —                 | Served from DB; exam schedule + holiday overrides; .ics export from real data                                                                            |
| Timetable — build / publish            | —               | —                    | ◐ dept          | ●               | —                 | Conflict detection: room, faculty, section overlaps; publish/unpublish                                                                                   |
| Notifications — receive / read         | ● own           | ● own                | ● own           | ● own           | ● own             | In-app, email, web push; per-channel + per-event prefs, quiet hours, delivery logging                                                                    |
| Announcements — post                   | —               | ● class/subject      | ● dept          | ● college       | —                 | Post to class, subject or department                                                                                                                     |
| Profile — view / edit                  | ● own           | ● own                | ● own           | ● own           | ● own             | Student-editable fields limited to what the college allows (phone, photo); enrolment read-only                                                           |
| Settings — own (password, notif prefs) | ● own           | ● own                | ● own           | ● own           | ● own             | Password change verifies current password; account deletion is a governed admin process, never an instant toast                                          |
| AI companion — ask                     | ● own data only | ● own data only      | ● own data only | ● own data only | —                 | Retrieval over the asker's own data; numbers from queried records, never model memory; labelled AI; per-user + per-college caps; kill switch per college |

## Structure, users & admin

| Feature                                                                            | S     | F             | H      | A         | P          | Notes                                                                                                 |
| ---------------------------------------------------------------------------------- | ----- | ------------- | ------ | --------- | ---------- | ----------------------------------------------------------------------------------------------------- |
| Departments / programmes / batches / sections / terms / subjects — CRUD            | —     | ◐ assigned    | ◐ dept | ●         | —          | Cannot delete a subject with records; only one active term per college                                |
| Faculty assignments                                                                | —     | ◐ own         | ◐ dept | ●         | —          | Attendance + grading permissions derive from this table                                               |
| User management — invite / activate / deactivate / reset / roles                   | —     | —             | ◐ dept | ●         | —          | Admin import only; no open public registration                                                        |
| Bulk import (CSV) — students, faculty, subjects, enrolments                        | —     | —             | —      | ●         | —          | Template, row validation, dry-run preview, error report for re-upload; promote students between terms |
| Reports — attendance / complaints / completion                                     | —     | ◐ own classes | ● dept | ● college | ◐ platform | Exportable for management + accreditation                                                             |
| College settings (threshold, grading, terms, categories, branding, notif defaults) | —     | —             | ◐ dept | ●         | —          | Live settings panel; see configurability-list.md                                                      |
| Audit log — read                                                                   | —     | ◐ own actions | ◐ dept | ● college | ● platform | Append-only; every sensitive action with who, what, when (attendance edits, grade changes)            |
| Data export (college's own data)                                                   | ● own | ◐ own         | ◐ dept | ● college | —          | College owns its data; export so a college can leave with it                                          |

## Platform (super-admin only)

| Feature                                     | S   | F   | H   | A             | P         | Notes                                                                     |
| ------------------------------------------- | --- | --- | --- | ------------- | --------- | ------------------------------------------------------------------------- |
| Create college tenant, set plan + limits    | —   | —   | —   | —             | ●         |                                                                           |
| View tenant health (users, storage, errors) | —   | —   | —   | —             | ●         |                                                                           |
| Suspend access for non-payment              | —   | —   | —   | —             | ●         | Read-only on lapse, never data deletion on day one                        |
| Impersonate for support                     | —   | —   | —   | —             | ● audited | Logged, time-boxed, visible to the college on request                     |
| Subscriptions / invoices / plan limits      | —   | —   | —   | ◐ own college | ●         | Per-student per-year; tiers Core / Plus / Pro; limits enforced in product |
| AI usage dashboard per tenant               | —   | —   | —   | ◐ own college | ●         | Cost per active student measured before pricing                           |

## Rules that apply everywhere

- Every query is scoped by `college_id` and, for students, by their own enrolment.
  A student can only ever fetch their own attendance, grades and complaints.
- API routes check role + college on every request — never trust the frontend.
- Directly opening another student's record URL returns a permission error — tested,
  not assumed (Phase 1 exit criteria).
- Sensitive changes (attendance edits, grade changes) always leave an audit trail.
- Unreleased grades are invisible to students. Deleted attendance / grades /
  complaints are soft-deleted, never hard-deleted.
- 2FA (authenticator app) is required for staff and admins at minimum; optional for
  students. Login rate limiting + lockout + login audit log.
