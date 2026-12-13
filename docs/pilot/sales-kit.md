# Sales kit — College Companion

_Everything here is tied to what ships today. No customer counts,
no ratings, no logos, no testimonials until a real pilot earns
them._

## One-page product summary

**College Companion** is a campus platform for colleges:
attendance, assignments, timetable, notes, announcements,
complaints, notifications and an optional AI companion — in one
calm app for students and staff, installable on phones from the
browser (no app store).

- **Faculty** mark attendance in under two minutes; students see
  percentages and at-risk flags immediately.
- **Assignments** run draft → publish → submit → grade → release,
  with unreleased grades invisible to students.
- **Complaints** become a tracked queue with categories, SLA
  targets and resolution times, instead of a register nobody
  reads.
- **Admins** import students/faculty/subjects from CSV, build the
  timetable, and see reports without chasing departments.
- **The AI companion** (Pro, off by default) answers a student
  only from their own records — never another student's — with
  per-user and per-college caps and an admin kill switch.
- **Roles are strict:** Student, Faculty, HoD, College Admin,
  Platform Super-Admin, each scoped to their department or
  college, re-checked from the database on every request.
  Accounts are invite-only; students never self-register.

Start free: **one department, one term** (`pilot-proposal.md`).

## Pricing sheet

Flat yearly fee per college. **Students never pay**, and the
price does not rise with every admission.

| Plan     | Price / year | Students    | Included                                                                          |
| -------- | ------------ | ----------- | --------------------------------------------------------------------------------- |
| **Core** | ₹49,999      | up to 1,000 | Attendance, assignments, timetable, notes, announcements                          |
| **Plus** | ₹99,999      | up to 3,000 | Everything in Core + complaints, email & push notifications, reports              |
| **Pro**  | ₹1,49,999    | unlimited   | Everything in Plus + AI companion, single sign-on, calendar feed, white-labelling |

- Prices exclude GST; 18% GST is added on the invoice
  (CGST + SGST within Maharashtra, IGST otherwise).
- During the free pilot every feature is switched on.
- Payment by Razorpay or bank transfer against a GST invoice
  generated in the product.
- If a plan lapses, the college keeps read access and export.
  Data is never deleted or held hostage for late payment.

## Security & privacy FAQ (for IT heads)

**Where is our data hosted?**
The app runs on Vercel. The PostgreSQL database is on Neon in
the **US East** region; files are in private Vercel Blob storage
(IAD1, Northern Virginia, USA). **College data is not currently
hosted in India** — we state that plainly rather than imply
otherwise. Email is sent via Resend; the AI companion, only when
your college enables it, calls Google's Gemini API.

**How is one college's data separated from another's?**
Every college is a separate tenant. Each request checks the
signed-in user's role _and_ college before touching data, and
automated cross-tenant isolation tests run in CI on every
change. Accounts are invite-only — there is no public sign-up.

**What sign-in protections exist?**
Two-factor authentication (TOTP) is required for faculty, HoD
and admin accounts. Per-account lockout after repeated failed
sign-ins, rate limits on auth endpoints, sign-out-everywhere,
and session revocation on password change. Passwords are stored
only as salted bcrypt hashes (cost factor 10).

**Can your team see our students' data?**
Platform support access is exceptional: time-boxed, requires a
written reason, shows a banner to the user, is audit-logged,
and is visible to your college admin, who can end it. Sensitive
changes (attendance edits, grade releases, role grants, support
access) are written to an audit trail your admins can review.
Attendance, grade and complaint records are never hard-deleted
by the app.

**What about the AI companion and student data?**
It is off by default for every college. When on, it answers
only from the signed-in user's own records, answers are labelled
AI-generated, usage is capped per user and per college, and
your admin has a kill switch. We store metering data only, not
question or answer text. Today it runs on Google Gemini's free
tier with seed/demo data only; a college's real student data is
sent to an AI provider only under terms agreed with that
college, stated in the privacy policy before any real data is
sent.

**DPDP roles?**
Under India's DPDP Act the college is the Data Fiduciary for
its students' and staff data; College Companion is the Data
Processor and handles data only to run the service. Every user
can export their own data from Settings; deletion requests are
reviewed by your admin and fulfilment anonymises the person
while preserving academic records the college must keep. A data
processing agreement template is available
(`docs/legal/dpa-template.md`, draft pending legal review).

**Backups and uptime — honestly?**
Neon keeps limited point-in-time history. Our backup/restore
scripts and runbook exist and are documented; scheduled backups
and a tested restore drill are being set up and will be in
place before the first paid contract. We do not claim a daily
backup schedule we have not switched on, and we do not publish
uptime percentages we have not measured. Service health is a
public live check on the status page.

**Certifications?**
None yet, and we will not claim one. We hold no ISO 27001 or
SOC 2 certification. An independent penetration test and
external legal review are scheduled before the first paid
contract; the privacy and terms pages are marked as drafts
until that review. If your IT review needs more detail, ask —
we would rather show the actual controls than a badge.

**Application hardening?**
Enforcing nonce-based Content-Security-Policy, HSTS, frame
denial and standard security headers; uploaded files checked by
content (magic bytes), stored privately, downloaded only via
short-lived signed links; no advertising trackers or analytics
cookies — strictly necessary cookies only (session, theme).
Traffic is TLS-encrypted via the hosting platform; database and
file storage are encrypted at rest by their providers.

## Also in this kit

- `pilot-proposal.md` — the free pilot offer and success metrics.
- `support-model.md` — channels, hours, severity targets.
- `contract-basics.md` — subscription terms outline (draft,
  pending legal review).
- `onboarding-runbook.md` — how a college goes live, step by step.
- Data processing agreement: `docs/legal/dpa-template.md`.
