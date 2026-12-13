# Contract basics — College Companion

> **DRAFT — pending legal review.** This is a plain-language
> outline of the terms we intend to contract on, written so a
> college can see the shape of the deal early. It is not a
> contract, not legal advice, and not a substitute for the
> reviewed agreement (including the data processing agreement
> in `docs/legal/dpa-template.md`) that will be signed before
> the first paid term.

## Subscription

- Plans are a **flat yearly fee per college** (Core ₹49,999 /
  Plus ₹99,999 / Pro ₹1,49,999, excluding 18% GST), with student
  caps per plan. Students never pay.
- The free pilot (one department, one term) needs no contract
  and no payment details; the pilot proposal states its terms.
- A paid term starts on payment against a GST invoice
  (Razorpay or bank transfer) and runs for one year.
- Renewal is by a new invoice; there is no auto-debit surprise.
- If a plan lapses, the college keeps **read access and data
  export**. Data is never deleted or held hostage for late
  payment. Write access resumes on renewal.

## Data ownership and roles

- **The college owns its data.** College Companion processes it
  only to provide the service.
- DPDP Act: the college is the **Data Fiduciary**; College
  Companion is the **Data Processor**. The DPA
  (`docs/legal/dpa-template.md`) governs processing, subprocessors
  and breach notification (colleges notified without undue
  delay; Data Protection Board and affected users where the
  DPDP Act requires it — see `docs/legal/breach-plan.md`).
- Subprocessors today: Vercel (hosting), Neon (database, US
  East), Vercel Blob (files, IAD1 USA), Resend (email), and
  Google Gemini (AI companion, only when the college enables
  it). The list changes only with notice to colleges.
- Data is **not currently hosted in India**. If that is a
  requirement, it must be agreed explicitly before signing.

## Exit and export

- Every user can export their own data at any time; the college
  admin can request a full college export (JSON/CSV — no
  lock-in formats).
- On termination or pilot non-conversion, personal data is
  deleted on the college's written request and deletion is
  confirmed in writing, after exporting records the college
  must retain.
- Deletion of an individual (DPDP erasure) anonymises the
  person and revokes sign-in while preserving academic records
  the college is required to keep.

## Service commitments we can keep

- Support per `support-model.md` (channels, hours, severity
  response targets). These are targets we report against, not
  yet contractual SLAs with credits — a solo founder promising
  99.9% uptime with penalties would be fiction.
- No published uptime percentage until we have measured one.
  The status page is a live health check.
- Backups: scheduled backups and a tested restore drill will
  be in place before the first paid contract (today: Neon
  point-in-time history plus documented backup/restore
  scripts). The contract will state the actual schedule once
  it is switched on — not before.
- Security controls as stated on the public security page,
  including its honest gaps: no ISO 27001 / SOC 2 today;
  independent penetration test and external legal review
  before the first paid contract.

## Liability (outline, for counsel)

- Liability capped at fees paid in the preceding 12 months,
  with carve-outs counsel advises (e.g. wilful misconduct,
  data-protection breaches caused by us).
- Neither party liable for indirect/consequential losses,
  subject to the same carve-outs.
- The college is responsible for the accuracy and lawfulness
  of data it imports, and for its admins' account security
  (including 2FA, which the product requires for staff).

## Changes

- Price changes apply from the next renewal, never mid-term,
  with at least 60 days' notice.
- Material changes to these terms or the subprocessor list are
  notified to the college admin by email before they take
  effect.
