# Support model — College Companion

_Commitments a solo founder can actually keep. If a target here
ever becomes unrealistic, we change this document and tell
colleges — we do not quietly miss it._

## Channels

1. **Email** — the support address published on the website
   (`SUPPORT_EMAIL`). This is the primary channel: it creates a
   written record both sides can refer to.
2. **In-product** — feature requests from Admin → Feature
   requests (logged, status visible to the college). For
   "something is broken", email is still faster to triage.
3. **Weekly check-in** during a pilot — a scheduled call with
   the college's named contact, with a written log.

We do not offer phone support or a 24×7 helpdesk. Colleges
buying from us should know that upfront; the severity targets
below are set accordingly.

## Hours

- **Support hours:** Monday–Saturday, 10:00–19:00 IST, excluding
  public holidays.
- Messages arriving outside support hours are picked up the next
  working day, except Severity 1 (below), which is monitored
  on a best-effort basis outside hours.

## Severity and response targets

Response = a human reply acknowledging the issue and the next
step, not an auto-reply. Resolution targets are goals we report
against in the pilot log, not contractual SLAs, until a paid
contract says otherwise.

| Severity                    | Meaning                                                                           | First response                               | Resolution goal                                  |
| --------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------ |
| **S1 — Down**               | Nobody at the college can sign in, or data is at risk                             | 2 hours (support hours); best-effort outside | Same working day, or a workaround + written plan |
| **S2 — Blocked**            | A core flow is broken for many users (attendance marking, submissions, timetable) | 4 support hours                              | 2 working days                                   |
| **S3 — Degraded**           | A feature misbehaves but a workaround exists                                      | 1 working day                                | Next release                                     |
| **S4 — Question / request** | How-to, configuration, feature request                                            | 2 working days                               | Answered, or logged with a status                |

## Escalation path

1. Email support with: college name, who is affected, what you
   were doing, what you expected, what happened, and a
   screenshot if possible. Never email student passwords or
   OTPs — we will never ask for them.
2. If an S1/S2 gets no response inside its target, reply to the
   same thread with "ESCALATION" in the subject. There is one
   escalation level — the founder — and the thread is the
   record.
3. Security issues: email the support address with enough
   detail to reproduce. Do not access or modify another
   college's data while testing. We acknowledge, fix confirmed
   issues, and credit reporters who want credit.
4. Incidents affecting multiple colleges get a written update
   to affected college admins (what happened, who is affected,
   since when, what we are doing, data impact, next update
   time) and the public status page stays a live check, not a
   cached badge.

## What support will never ask

- Passwords, OTPs, or 2FA codes.
- Payment outside the invoice/Razorpay/bank-transfer details on
  the GST invoice.
- Student data over personal chat apps. Exports and imports go
  through the product or email to the college admin.

## Measuring ourselves

During a pilot, support load is one of the four success metrics
(requests per 100 users per month, from the feature-request log
until a ticket system exists), and every S1/S2 is written into
the pilot log with its response and resolution times. If we
miss a target, the log says so.
