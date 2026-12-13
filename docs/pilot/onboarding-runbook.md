# Onboarding runbook — a new college, no heroics

_Written so the second college onboards exactly like the first,
using only this document, the in-product setup checklist and the
help centre. If a step needs knowledge that is not written here,
that is a bug in this runbook — fix the runbook._

## Before you start

- [ ] Pilot proposal agreed: department, term dates, named
      contact at the college, success-metric targets in writing
      (`pilot-proposal.md`).
- [ ] College's data lists requested: students (name, email,
      roll number, section), faculty (name, email, subjects),
      subjects (code, name), sections, weekly timetable.
      Send the CSV templates from Admin → Import.
- [ ] Training slot booked with the department's faculty
      (45–60 minutes) for before go-live.

## 1. Approve the college

1. College applies at `/request-access` (or you log the request
   for them with their consent).
2. Platform → Signup requests → **Approve**. This creates the
   tenant on a trial (all features on), with the first-admin
   invite emailed to the contact.
   - If the invite email cannot be sent yet (email domain not
     verified), the approval screen says so honestly — arrange
     the admin's first sign-in manually and record how in the
     pilot log. Never share passwords over chat.
3. Platform → Tenants → open the college. Confirm: plan/trial
   state, student cap, AI companion **off** unless the college
   agreed in writing to enable it.

## 2. College admin first sign-in

1. Admin opens the activation link, sets a password, and sets
   up two-factor authentication (required for staff/admin).
2. Admin opens **Admin → Setup** — the checklist derives its
   state from real data; work top to bottom:
   - [ ] Branding: logo and/or college colour (Settings).
   - [ ] Terms accepted.
   - [ ] Departments created (Structure).
   - [ ] Faculty invited (Invite / Import).
   - [ ] Students imported (Import — dry-run first, fix the
         plain-language errors, then commit).
   - [ ] Timetable published (Timetable).
   - [ ] First attendance marked (the go-live proof).

## 3. Import the data

1. Structure first: department → programme/batch → sections →
   term (set the pilot term active) → subjects.
2. Faculty import, then assign faculty to exact
   (subject, section) pairs. Never bulk-assign across sections
   "to save time" — exact pairs are a correctness rule.
3. Student import with roll numbers; enrol students into
   subjects/sections.
4. Spot-check counts against the college's lists: students,
   faculty, subjects. Record the counts in the pilot log.
5. Invite emails go out; students/faculty activate and set
   passwords. Nobody is given a shared password.

## 4. Timetable

1. Build the weekly timetable for the pilot department's
   sections (Admin → Timetable): subject, faculty, day, time,
   room. Mark breaks and non-subject slots as such.
2. Add college holidays in Settings — they feed the calendar
   export and the pilot adoption metric's denominator.
3. Publish. Verify as a student (test account or support
   access with a written reason): timetable visible, calendar
   feed subscribes if the college uses it.

## 5. Training (the session that decides adoption)

- Faculty (45 min): sign in + 2FA, mark attendance in under two
  minutes (Help → "Mark attendance in under two minutes"),
  edit within the window, publish an assignment, release
  grades, answer a complaint assigned to you.
- Admin (30 min): setup checklist, imports, invites, reports,
  billing page, feature requests, data requests queue.
- Students: no session needed — the help centre covers
  submit/attendance/complaints/companion, and installing the
  app on their phone (Help → "Install College Companion on
  your phone").

## 6. Go-live checks

- [ ] A faculty member marks a real lecture; students see the
      percentage change.
- [ ] A student submits a test assignment; faculty grades and
      releases; student sees the grade only after release.
- [ ] A test complaint is filed, assigned, resolved; the
      resolution time appears in Platform → Pilot metrics.
- [ ] Announcement posted to one section reaches only that
      section.
- [ ] Admin can export their own data from Settings.
- [ ] Pilot metrics page shows sane denominators (scheduled
      lectures > 0, student count matches the import).
- [ ] Support email and severity targets shared with the named
      contact (`support-model.md`).

## 7. During the pilot

- Weekly check-in with the named contact; write it in the pilot
  log (`pilot-log-template.md`) the same day.
- Feature requests go in Admin → Feature requests (theirs) or
  Platform → Feature requests (anything you hear). Build what
  multiple colleges need.
- Never ship a breaking change in the college's exam week
  (release checklist in `docs/operations.md`).
- Support access to their tenant only with a written reason;
  the college admin can see and end it.

## 8. End of term

1. Pull the four metrics (Platform → Pilot metrics) and compare
   with the agreed targets — honestly, including misses.
2. Review meeting with the named contact: metrics, issue log,
   what would make them continue.
3. If continuing: issue the GST invoice for the chosen plan
   (Admin → Billing / Platform → tenant), payment activates the
   plan; expand beyond the pilot department.
4. If not continuing: full export to the college, then delete
   personal data on their written request and confirm in
   writing (`contract-basics.md` exit terms).
5. Ask permission before using their name, a quote, or metrics
   anywhere public (checklist in `pilot-log-template.md`).
   Until permission exists, they are "a pilot college", unnamed.
