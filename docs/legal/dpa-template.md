# Data Processing Agreement — template (Phase 4, D3)

**Draft — pending legal review.** For execution between a college
("College", Data Fiduciary) and College Companion ("Processor")
before real student data is processed. Bracketed items are filled
per college.

## 1. Roles and scope

1.1 The College is the Data Fiduciary under the Digital Personal
Data Protection Act, 2023 for personal data of its students and
staff ("College Data"). The Processor processes College Data only
on the College's documented instructions, to provide the College
Companion service described in the order/agreement between the
parties.

1.2 Categories of data subjects: students, faculty, heads of
department, college administrators. Categories of personal data:
as listed in the data register (`docs/legal/data-register.md`),
which forms part of this agreement.

## 2. Processor obligations

2.1 Process College Data only for the service; no sale, no
advertising use, no model training on College Data by the
Processor.

2.2 Confidentiality: personnel with access are bound by
confidentiality; production access is limited to named operators,
never shared accounts.

2.3 Security measures: role- and college-scoped authorisation on
every request; staff two-factor authentication; login lockout and
rate limiting; TLS in transit; private file storage with signed,
expiring URLs; content-verified uploads; security headers; audit
trail for sensitive changes; platform support access only as
time-boxed, reasoned, college-visible impersonation.

2.4 Subprocessors: Vercel (hosting/storage), Neon (database),
Resend (email), Google Gemini API (AI companion, only if the
College enables it, under the terms then agreed). The Processor
gives [30] days' notice of subprocessor changes; the College may
object on reasonable grounds.

2.5 Assistance: the Processor provides self-serve export and a
tracked deletion workflow so the College can meet data-subject
rights (access, correction, erasure, grievance) within statutory
timelines. Deletion anonymises identity and revokes credentials;
academic records are preserved without identity.

2.6 Retention: per the data register. On termination, College Data
is made available for export for [60] days, then deleted or
anonymised, except records the Processor must retain by law.

## 3. Breach notification

The Processor notifies the College without undue delay and in any
case within [72] hours of becoming aware of a personal-data
breach affecting College Data, with the information then
available, and cooperates with the College's notifications to the
Data Protection Board and affected data principals. See
`docs/legal/breach-plan.md`.

## 4. College obligations

4.1 The College warrants a lawful basis for the data it provides,
including verifiable parental consent where a student is under 18.

4.2 The College keeps admin accounts accurate, enforces staff 2FA,
and reviews deletion requests promptly (30-day target).

## 5. Liability and term

Liability caps and governing law follow the main agreement
(Indian law). This DPA lasts while the Processor holds College
Data.

Signed: [College name, authorised signatory, date] ·
[College Companion, authorised signatory, date]
