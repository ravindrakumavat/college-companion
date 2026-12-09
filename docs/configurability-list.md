# Configurability List — College Companion (Phase 0, locked)

## Sign-off

Approved by Ravindra Kumawat, 2026-12-09 — shared database with college_id isolation, five roles (Student, Faculty, HoD, College Admin, Super-Admin), college-email sign-in with admin invite only.

Each item is marked **Setting** (changeable in the college admin panel, no code) or
**Fixed** (platform-level, same for every college). The rule: if a new college needs a
developer to change it, it is a services business, not a product.

## Settings (per college, admin panel)

| Item                                 | Default / notes                                                                                             |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Attendance threshold (%)             | 75% — drives "at risk" flags and eligibility                                                                |
| Attendance edit window + lock period | Faculty can edit within the window with a reason; locked after                                              |
| Late-submission policy               | Late flag rules, grace period, whether late work is accepted                                                |
| Resubmission policy                  | Whether / how often a student may resubmit                                                                  |
| Term structure                       | Semesters vs trimesters; term start/end dates; one active term per college                                  |
| Grading scale                        | CGPA scale, marks scheme, internal / external split                                                         |
| Complaint categories                 | e.g. hostel, mess, infrastructure, academics                                                                |
| Complaint SLAs + escalation          | SLA timer per category; escalation for overdue items                                                        |
| Branding                             | College name, logo, colours; subdomain (e.g. college-name.yourproduct.in); emails from the college's domain |
| Notification defaults                | Default channels + events; quiet hours; digest (daily summary) option                                       |
| Academic structure                   | Departments, programmes, batches, sections, subjects, faculty assignments                                   |
| Exam schedule + holiday overrides    | Served in the timetable; .ics export generated from real data                                               |
| Storage quota                        | Per-college quota with admin visibility                                                                     |
| AI companion                         | Per-college usage caps + kill switch                                                                        |
| Student-editable profile fields      | Which fields a student may edit (phone, photo); enrolment stays read-only                                   |

## Fixed (platform-level)

| Item             | Notes                                                                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenancy model    | Shared database, `college_id` on every table, enforced in middleware + data layer + tests                                                                               |
| Roles            | Five roles only: Student, Faculty, HoD, College Admin, Platform Super-Admin                                                                                             |
| Identity         | College-email sign-in; admin import / invite only; no open public registration                                                                                          |
| Audit log        | Append-only; admin-readable; attendance edits and grade changes always logged with previous value                                                                       |
| Soft-delete      | Attendance, grades, complaints are never hard-deleted                                                                                                                   |
| Email uniqueness | Unique per college, not globally — the same person can exist at two colleges                                                                                            |
| One active term  | Only one active term per college at a time                                                                                                                              |
| Auth             | Via auth library (Auth.js / Supabase Auth) — never hand-rolled; hashed passwords, secure sessions, 2FA for staff/admins                                                 |
| File storage     | Private buckets by default; downloads via short-lived signed URLs after a permission check; type + size limits; virus scanning; type verified by content, not extension |
| Data residency   | Hosting region recorded at onboarding; standard Postgres + S3 so a move is not a rebuild                                                                                |
| Plan tiers       | Core (attendance / assignments / timetable) · Plus (+ complaints, notifications, reports) · Pro (+ AI companion, SSO, integrations); limits enforced in product         |
| Pricing model    | Per-student, per-year subscription; free pilot = one department, one term                                                                                               |

## Data rules (written down in Phase 0)

- **Retention:** old notifications, logs and deleted accounts purged on schedule; backups
  expire on the same policy.
- **Export:** a college can export its data at any time; the college owns its data.
- **Deletion:** data-subject export / deletion requests fulfilled within a defined time;
  account deletion is a governed admin process, not an instant action.
- **Breach plan:** who is notified, in what order, within what time — written before it
  is needed (drafted in Phase 4).
- **Consent & purpose:** collect only what the product uses; document why each field exists.

## Triggers to revisit a "fixed" decision

- **Per-college database:** only if a contract demands it, a data-residency requirement
  forces it, or one college's scale forces it.
- **New role:** only if at least two colleges need the same role; otherwise configure
  with the five roles.
- **Custom feature:** log every college's request in one place, tagged by tenant; build
  what multiple colleges need, configure what one college needs, say no to one-off
  code forks.
