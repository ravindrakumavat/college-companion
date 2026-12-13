# Free pilot proposal — College Companion

_One department, one term, free. This is the offer we make to a
college, in writing, before anyone commits to anything._

## What the pilot is

Your college runs College Companion for **one department for one
academic term, free of charge**. No payment details upfront, no
contract, no obligation to continue. If it is not working for your
department, you walk away with nothing owed and your data exported
or deleted — your choice (see "Exit terms").

During the pilot every feature is switched on, including the ones
that later sit in higher plans, so your faculty and students judge
the whole product, not a cut-down trial.

## What is in scope

- Attendance marking by faculty, with student-wise percentages and
  at-risk flags below your college's threshold.
- Assignments: publish, submit, grade, release grades when ready.
- Weekly timetable, published to students and faculty.
- Notes and announcements to exactly the class they belong to.
- Student complaints with a tracked queue and resolution times.
- Notifications in-app, by email and web push (subject to your
  college's plan and preferences after the pilot).
- Optional AI companion that answers students only from their own
  records. It is off by default and only switched on with your
  written agreement on the terms (see the security FAQ in
  `sales-kit.md`).

One department means one department's students, faculty, subjects
and timetable. Other departments join when you move to a paid plan.

## What your college provides

1. **A named contact** — one person (HoD office, admin office, or
   a faculty coordinator) who owns the pilot on your side and
   joins a short weekly check-in.
2. **Data lists** — students, faculty, subjects and sections for
   the pilot department, as spreadsheets (CSV templates provided).
   We import with you; nobody re-types registers.
3. **One training slot** — 45–60 minutes with the department's
   faculty, on-site or on a call, before go-live.
4. **Honest feedback** — what breaks, what confuses people, what
   is missing. Feature requests are logged in the product itself
   (Admin → Feature requests) so nothing depends on memory.

## What we provide

- Setup of your college tenant: branding, departments, terms,
  imports, timetable, staff and student invites.
- The faculty training session and short role-based help guides
  in the product (Help centre).
- A weekly check-in with a written log of issues and fixes
  (`pilot-log-template.md`).
- Support as described in `support-model.md` — the same support
  paying colleges get, so the pilot tests that too.

## Success metrics — agreed before we start

We measure four things, computed from the product's own data
(Platform → Pilot metrics), and review them with your named
contact at the end of the term:

| Metric                              | Definition                                                                                                  | Target to agree                                           |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Faculty attendance-marking adoption | Scheduled lectures (published timetable, holidays excluded) with attendance marked in the app, last 30 days | _e.g. ≥ 80% of lectures marked in-app_                    |
| Student weekly active use           | Students with a submission, complaint, companion question or notification read in the last 7 days           | _e.g. ≥ 60% of pilot students weekly_                     |
| Complaint resolution time           | Median hours from complaint filed to resolved, compared with your current process                           | _e.g. faster than the current process, measured honestly_ |
| Support load                        | Feature/support requests logged per 100 users per month                                                     | _e.g. trending down after week 3_                         |

Targets are filled in together before go-live — the numbers above
are examples, not promises. If we miss them, the end-of-term
review says so plainly, with the data.

## After the pilot

Pricing is a **flat yearly fee per college — students never
pay**, and the price does not rise with every admission:

| Plan | Price (per year, excl. 18% GST) | Students    | Adds                                                         |
| ---- | ------------------------------- | ----------- | ------------------------------------------------------------ |
| Core | ₹49,999                         | up to 1,000 | Attendance, assignments, timetable, notes, announcements     |
| Plus | ₹99,999                         | up to 3,000 | Complaints, email/push notifications, reports                |
| Pro  | ₹1,49,999                       | unlimited   | AI companion, single sign-on, calendar feed, white-labelling |

GST invoices are issued by the product; payment is by Razorpay or
bank transfer. If a plan ever lapses, the college keeps read
access and data export — data is never held hostage or deleted
for late payment.

## Exit terms

- **Your data is yours.** The college owns its data; we process
  it only to run the service (DPDP: college = Data Fiduciary,
  College Companion = Data Processor).
- At any point, every user can export their own data, and the
  college admin can request a full export.
- If you do not continue, we delete the pilot tenant's personal
  data on your written request and confirm deletion in writing.
  Academic records your college must retain are exported to you
  first.
- No lock-in formats: exports are JSON/CSV.

## Honest limitations, stated upfront

- We are in pilot stage. We hold **no ISO 27001 or SOC 2
  certification**, and an independent penetration test and
  external legal review are scheduled **before the first paid
  contract**.
- Data is currently hosted outside India (database: Neon, US
  East; files: Vercel Blob, Northern Virginia, USA). If your
  college requires India-hosted data, tell us before the pilot —
  we will say plainly whether we can meet that yet.
- Support is founder-led (see `support-model.md` for hours and
  response targets we can actually keep).

## Next step

Reply with your department, approximate student/faculty counts,
and your named contact. We schedule the setup session and agree
the success-metric targets in writing before go-live.
