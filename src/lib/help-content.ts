// Help centre content (Phase 5, E2). Static, plain language, tied
// to what actually ships — no invented features or numbers. The
// /help page filters this client-side; keep entries short and
// task-shaped ("how do I…"), grouped by role.

export type HelpGuide = {
  id: string
  role: 'Faculty' | 'College admin' | 'Student'
  title: string
  summary: string
  steps: string[]
}

export const HELP_GUIDES: HelpGuide[] = [
  {
    id: 'faculty-mark-attendance',
    role: 'Faculty',
    title: 'Mark attendance in under two minutes',
    summary: 'Open today’s lecture, tap the students who are absent, save.',
    steps: [
      'Sign in and open Attendance. Lectures assigned to you for today are listed first.',
      'Tap the lecture you are taking. The class list loads with everyone marked present.',
      'Tap a student to mark them absent, late or excused. Use search if the class is large.',
      'Tap Save. Students see the updated attendance straight away.',
      'Made a mistake? You can edit the sheet within the edit window your college sets (48 hours by default); after the lock window it becomes read-only.',
    ],
  },
  {
    id: 'faculty-assignments',
    role: 'Faculty',
    title: 'Create, grade and release an assignment',
    summary: 'Draft first, publish when ready, release grades in one go.',
    steps: [
      'Open Assignments and choose New assignment. Pick the subject and section — students outside that exact section never see it.',
      'Set the due date and total marks, attach a file if needed, and save as draft to check it.',
      'Publish when ready. Students in the section are notified.',
      'Open the assignment to see submissions, download files and enter marks.',
      'Grades stay invisible to students until you release them. Release when the whole class is graded.',
    ],
  },
  {
    id: 'faculty-notes-announcements',
    role: 'Faculty',
    title: 'Publish notes and announcements',
    summary: 'Share material with exactly the class it belongs to.',
    steps: [
      'Open Notes and upload the file, choosing the subject and section it is for.',
      'Only students enrolled in that subject and section can see the note.',
      'For announcements, open Announcements and choose the audience: your class, a subject, your department, or — for college admins — the whole college.',
      'Pin an announcement if it should stay at the top.',
    ],
  },
  {
    id: 'admin-setup',
    role: 'College admin',
    title: 'Set up your college (setup checklist)',
    summary: 'Branding, terms, departments, faculty, students, timetable, first attendance.',
    steps: [
      'Open Setup in the admin menu. The checklist shows what is done, based on your real data — nothing to tick by hand.',
      'Add your logo or college colour in Settings, and accept the terms.',
      'Create departments, programmes, batches and sections under Structure.',
      'Invite faculty, then import students from a CSV.',
      'Build and publish the timetable. Setup is complete once a faculty member marks the first attendance.',
    ],
  },
  {
    id: 'admin-import-students',
    role: 'College admin',
    title: 'Import students from a CSV',
    summary: 'Download the template, preview every row, confirm only when it looks right.',
    steps: [
      'Open Import and download the students template. Keep the column headings exactly as they are.',
      'Fill one row per student: name, college email, roll number, department code, phone if you have it.',
      'Upload the file. You get a preview — nothing is saved yet.',
      'Fix any rows shown with errors (the preview says in plain words what is wrong), or download the error report to fix them in your spreadsheet.',
      'Confirm the import. Students get an activation email to set their password.',
    ],
  },
  {
    id: 'admin-invite-staff',
    role: 'College admin',
    title: 'Invite staff and students',
    summary: 'One by one from Invite, or in bulk from Import.',
    steps: [
      'Open Invite, enter the person’s name, college email and role, and send.',
      'They receive an activation email and set their own password. Nobody else knows it.',
      'For many people at once, use Import with the faculty or students template instead.',
      'If an activation email does not arrive, check the Delivery log, then re-send the invite.',
    ],
  },
  {
    id: 'admin-billing',
    role: 'College admin',
    title: 'Plans, invoices and renewal',
    summary: 'Flat yearly price for the college. Students never pay.',
    steps: [
      'Open Billing to see your current plan, student limit, storage and renewal date.',
      'Invoices are listed there with GST shown separately. Open one to print or save it as a PDF.',
      'Pay online when checkout is enabled for your college, or by bank transfer — the platform team records manual payments and your plan activates.',
      'If a plan lapses, the college becomes read-only after the grace period. Your data is never deleted; paying reactivates everything.',
    ],
  },
  {
    id: 'admin-timetable',
    role: 'College admin',
    title: 'Build and publish the timetable',
    summary: 'Conflicts are flagged before students ever see a clash.',
    steps: [
      'Open Timetable and add slots for each section: subject, faculty, day, time and room.',
      'If a faculty member or section would be double-booked, the clash is shown before you save.',
      'Publish the timetable when it is ready. Unpublished slots stay invisible to students.',
      'Add holidays in Settings so those dates are skipped in students’ calendar feeds.',
    ],
  },
  {
    id: 'student-submit-assignment',
    role: 'Student',
    title: 'Submit an assignment',
    summary: 'Upload before the deadline; late rules are shown on the assignment.',
    steps: [
      'Open Assignments and tap the assignment. Check the due date and allowed file types.',
      'Upload your file and submit. You will see a confirmation with the time.',
      'If resubmission is allowed, you can replace your file until the deadline (plus any grace period your college sets).',
      'Marks appear only after your faculty releases them.',
    ],
  },
  {
    id: 'student-attendance',
    role: 'Student',
    title: 'Check your attendance',
    summary: 'Subject-wise percentage and how many lectures you can still miss.',
    steps: [
      'Open Attendance to see each subject’s percentage against your college’s threshold.',
      'Subjects below the threshold are flagged so you can plan which lectures not to miss.',
      'Excused absences do not count against you. If a record looks wrong, ask the faculty member who marked it.',
    ],
  },
  {
    id: 'student-complaints',
    role: 'Student',
    title: 'File and track a complaint',
    summary: 'Hostel, mess, academic or other — with a visible status.',
    steps: [
      'Open Complaints and describe the issue. Pick the category that fits best.',
      'You get a complaint number and can follow its status as staff work on it.',
      'Staff replies appear on the complaint. Internal staff notes are never shown to you.',
    ],
  },
  {
    id: 'student-companion',
    role: 'Student',
    title: 'Ask the AI companion',
    summary: 'Answers from your own records only — never anyone else’s.',
    steps: [
      'Open Companion and ask about your attendance, deadlines, timetable or released grades.',
      'Answers are AI-generated from your own data only. It cannot see other students’ records, and will say so if asked.',
      'There is a daily question limit set by your college. The remaining count is shown under the input.',
      'Use the thumbs-up or report button on an answer if it helped or looks wrong.',
    ],
  },
  {
    id: 'student-install-app',
    role: 'Student',
    title: 'Install College Companion on your phone',
    summary: 'Add it to your home screen — no app store needed.',
    steps: [
      'Android (Chrome): open the site, tap the ⋮ menu, then “Install app” or “Add to Home screen”.',
      'iPhone (Safari): open the site, tap Share, then “Add to Home Screen”.',
      'The installed app opens full-screen from your home screen and stays signed in.',
      'It still needs an internet connection — your records are never stored on the phone, so a lost phone does not leak your data.',
      'Want notifications? After installing, open Settings in the app and turn on push notifications for this device.',
    ],
  },
  {
    id: 'student-data',
    role: 'Student',
    title: 'Download or delete your data',
    summary: 'Your records, your rights — export any time from Settings.',
    steps: [
      'Open Settings and find “Export or delete your data”.',
      'Download my data gives you a JSON copy of your profile, attendance, released grades, submissions and complaints (once a day).',
      'Request account deletion sends a request to your college admin. If fulfilled, your identity is anonymised and sign-in revoked; academic records your college must keep are preserved without your identity.',
    ],
  },
]

/** Client-side search: every word must appear in title/summary/steps/role. */
export function searchHelpGuides(query: string): HelpGuide[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return HELP_GUIDES
  return HELP_GUIDES.filter((guide) => {
    const haystack = [guide.role, guide.title, guide.summary, ...guide.steps]
      .join(' ')
      .toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}
