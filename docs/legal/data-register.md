# Data register — consent, purpose, retention (Phase 4, D3)

Every personal field in `prisma/schema.prisma`, why it exists, and
how long it is kept. Draft pending legal review. Retention periods
are enforced in code (`RETENTION_DAYS` in `src/lib/privacy.ts`,
daily purge at `/api/cron/retention`); everything else is kept for
the life of the college's use of the service unless a deletion
request anonymises the person.

Roles: the **college is Data Fiduciary** for student/staff data;
College Companion is **Data Processor**. Lawful basis is the
college's academic function and the user's account; consent-based
processing (push notifications) is withdrawable in Settings.

## Identity & account (`users`, `user_roles`)

| Field                                               | Purpose                                                     | Retention                                           |
| --------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------- |
| name, email, rollNumber                             | Identify the person in their college; sign-in; class lists  | Until deletion fulfilment (anonymised)              |
| phone, address, avatarUrl                           | Optional contact/profile, only if the college provides them | Same                                                |
| passwordHash                                        | Legacy credential hash; sign-in uses `accounts.password`    | Cleared on anonymisation                            |
| emailVerified, mustSetPassword, isActive, deletedAt | Account lifecycle                                           | Same                                                |
| failedLoginAttempts, lockedUntil                    | Login lockout (brute-force defence)                         | Reset on success; cleared on anonymisation          |
| twoFactorEnabled                                    | Staff 2FA enforcement                                       | Same                                                |
| notificationPrefs (Json)                            | Email/push/digest/quiet-hours choices; calendar-feed nonce  | Cleared on anonymisation                            |
| departmentId, roles                                 | Scope every query (college + department + role)             | Roles kept after anonymisation for record integrity |

## Authentication artefacts

| Table           | Personal data                                                       | Retention                                                        |
| --------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `sessions`      | token (unhashed — known risk, DECISIONS.md), IP, user-agent, expiry | Deleted on revoke/sign-out-everywhere; expired rows purged daily |
| `accounts`      | provider ids, OAuth tokens (SSO hooks), password hash               | Deleted on anonymisation                                         |
| `verifications` | reset/verify tokens                                                 | Purged daily after expiry                                        |
| `two_factors`   | TOTP secret, backup codes                                           | Deleted on anonymisation                                         |

## Academic records (never hard-deleted, never retention-purged)

| Table                                                  | Personal data                                                                | Retention                                    |
| ------------------------------------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------- |
| `enrolments`, `faculty_assignments`                    | who studies/teaches what                                                     | Life of college tenancy                      |
| `attendance_sessions`, `attendance_records`            | presence per lecture, who marked it                                          | Same; anonymised identity after deletion     |
| `assignments`, `submissions`, `grades`                 | work submitted, marks, feedback; grades student-visible only when released   | Same                                         |
| `files`, `notes`, `announcements`, `timetable_slots`   | uploads (private storage, signed URLs), authorship                           | Same                                         |
| `complaints`, `complaint_replies`, `complaint_history` | grievance text (may be sensitive), internal staff notes flagged `isInternal` | Same; internal notes never in student export |

## Operations & logs (retention-purged)

| Table                       | Personal data                                                        | Retention                                     |
| --------------------------- | -------------------------------------------------------------------- | --------------------------------------------- |
| `notifications`             | title/body per user                                                  | **180 days**                                  |
| `notification_deliveries`   | email/push decision, title/body, provider id                         | **180 days**                                  |
| `push_subscriptions`        | device endpoint + keys, user-agent                                   | Until unsubscribe/dead endpoint/anonymisation |
| `ai_request_logs`           | model, outcome, token counts, feedback — **no question/answer text** | **90 days**                                   |
| `audit_logs`                | actor, action, before/after values, IP                               | **730 days**                                  |
| `impersonation_sessions`    | super-admin, target, reason, window                                  | Life of tenancy (accountability)              |
| `import_jobs`               | file name/hash, row counts, error report key                         | Life of tenancy                               |
| `data_requests`             | export/deletion requests, decision + reason                          | Life of tenancy (rights evidence)             |
| `subscriptions`, `invoices` | college billing records (no student data)                            | Life of tenancy + statutory                   |

## Subprocessors

Vercel (hosting, private blob storage), Neon (Postgres), Resend
(email), Google Gemini API (AI companion, only when a college
enables it; free tier with seed/demo data only until a paid
agreement). No advertising/analytics processors.

## Rights implementation

- **Export:** Settings → Your data → `GET /api/me/export`, own-data
  JSON, released grades only, no internal complaint notes, 1/24h,
  audited, blocked during impersonation.
- **Erasure:** Settings deletion request → college-admin decision
  at `/admin/data-requests` → anonymise identity + revoke
  credentials/sessions/TOTP/push in one transaction; academic rows
  preserved unattributable. Super-admin cannot decide.
- **Correction:** via college admin; academic corrections
  audit-logged.
- **Grievance:** `SUPPORT_EMAIL` env, shown on /privacy + /terms;
  30-day response target, then Data Protection Board.
