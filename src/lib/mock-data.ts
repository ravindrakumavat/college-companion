// ---------------------------------------------------------------------------
// Centralised mock data for the College Companion app.
// All pages read from here so values stay consistent across the experience.
// ---------------------------------------------------------------------------

export const student = {
  name: 'Aarav Mehta',
  initials: 'AM',
  email: 'aarav.mehta@vesit.edu.in',
  rollNumber: 'CS21B074',
  department: 'Computer Engineering',
  semester: 6,
  year: 'Third Year',
  gpa: 8.74,
  rank: 12,
  totalStudents: 240,
  phone: '+91 98765 43210',
  address: 'Hostel Block C, Room 412, VESIT, Chembur, Mumbai',
  avatar: '',
  joinedAt: '2021-08-12',
}

export type Subject = {
  code: string
  name: string
  faculty: string
  color: string // tailwind ring/text color
  attended: number
  total: number
}

export const subjects: Subject[] = [
  {
    code: 'CSC601',
    name: 'System Programming',
    faculty: 'Dr. Anjali Rao',
    color: 'sky',
    attended: 38,
    total: 42,
  },
  {
    code: 'CSC602',
    name: 'Cryptography & Sec.',
    faculty: 'Prof. Vikram Joshi',
    color: 'violet',
    attended: 30,
    total: 40,
  },
  {
    code: 'CSC603',
    name: 'Mobile Computing',
    faculty: 'Dr. Neha Sharma',
    color: 'emerald',
    attended: 26,
    total: 38,
  },
  {
    code: 'CSC604',
    name: 'AI & Soft Computing',
    faculty: 'Prof. Rahul Iyer',
    color: 'amber',
    attended: 35,
    total: 39,
  },
  {
    code: 'CSDLO601',
    name: 'Cloud Computing',
    faculty: 'Dr. Sara Khan',
    color: 'rose',
    attended: 20,
    total: 36,
  },
  {
    code: 'CSL601',
    name: 'Sys. Programming Lab',
    faculty: 'Prof. Anjali Rao',
    color: 'cyan',
    attended: 14,
    total: 14,
  },
]

export type Assignment = {
  id: string
  title: string
  subject: string
  dueDate: string // ISO
  status: 'pending' | 'submitted' | 'graded' | 'overdue'
  grade?: string
  description: string
}

export const assignments: Assignment[] = [
  {
    id: 'a1',
    title: 'Lex & Yacc parser implementation',
    subject: 'System Programming',
    dueDate: '2026-05-19T23:59:00',
    status: 'pending',
    description:
      'Build a calculator using lex and yacc with floating point and parenthesis support.',
  },
  {
    id: 'a2',
    title: 'AES-128 encryption demo',
    subject: 'Cryptography & Sec.',
    dueDate: '2026-05-22T23:59:00',
    status: 'pending',
    description: 'Implement AES-128 in Python and provide a 1-page report on key expansion.',
  },
  {
    id: 'a3',
    title: 'Android sensor app prototype',
    subject: 'Mobile Computing',
    dueDate: '2026-05-25T23:59:00',
    status: 'pending',
    description: 'Build a prototype Android app that visualises accelerometer data in real-time.',
  },
  {
    id: 'a4',
    title: 'Genetic algorithm for TSP',
    subject: 'AI & Soft Computing',
    dueDate: '2026-05-12T23:59:00',
    status: 'submitted',
    description: '20-city travelling salesman solved with a genetic algorithm.',
  },
  {
    id: 'a5',
    title: 'AWS EC2 deployment report',
    subject: 'Cloud Computing',
    dueDate: '2026-05-08T23:59:00',
    status: 'graded',
    grade: 'A',
    description: 'Deploy a Node.js service to EC2 with autoscaling. Report due with screenshots.',
  },
  {
    id: 'a6',
    title: 'OS scheduling case study',
    subject: 'System Programming',
    dueDate: '2026-05-04T23:59:00',
    status: 'overdue',
    description: 'Comparative case study of Linux CFS vs. Windows scheduler.',
  },
]

export type Exam = {
  subject: string
  date: string
  time: string
  duration: string
  hall: string
}

export const exams: Exam[] = [
  {
    subject: 'System Programming',
    date: '2026-05-21',
    time: '10:00 AM',
    duration: '3h',
    hall: 'Hall A · 312',
  },
  {
    subject: 'Cryptography & Sec.',
    date: '2026-05-24',
    time: '10:00 AM',
    duration: '3h',
    hall: 'Hall A · 312',
  },
  {
    subject: 'Mobile Computing',
    date: '2026-05-27',
    time: '02:00 PM',
    duration: '3h',
    hall: 'Hall B · 207',
  },
  {
    subject: 'AI & Soft Computing',
    date: '2026-05-30',
    time: '10:00 AM',
    duration: '3h',
    hall: 'Hall A · 312',
  },
  {
    subject: 'Cloud Computing',
    date: '2026-06-02',
    time: '02:00 PM',
    duration: '3h',
    hall: 'Hall C · 105',
  },
]

export type Announcement = {
  id: string
  title: string
  body: string
  category: 'academic' | 'event' | 'placement' | 'admin'
  postedAt: string
  pinned?: boolean
}

export const announcements: Announcement[] = [
  {
    id: 'n1',
    title: 'Hackathon registration is now open',
    body: 'Register your team of 4 for VESIT Hackfest 2026 by 18 May. Prize pool worth ₹2 lakhs.',
    category: 'event',
    postedAt: '2026-05-16T10:30:00',
    pinned: true,
  },
  {
    id: 'n2',
    title: 'Semester 6 datesheet released',
    body: 'Final datesheet for end-semester exams has been published. Please verify your hall ticket.',
    category: 'academic',
    postedAt: '2026-05-15T15:00:00',
    pinned: true,
  },
  {
    id: 'n3',
    title: 'TCS recruitment drive — 22 May',
    body: 'On-campus drive for TCS Digital. Eligibility: CGPA ≥ 7.0, no active backlogs.',
    category: 'placement',
    postedAt: '2026-05-14T09:15:00',
  },
  {
    id: 'n4',
    title: 'Library timings extended for exam week',
    body: 'The library will remain open from 8:00 AM to 11:00 PM during the exam week.',
    category: 'admin',
    postedAt: '2026-05-13T18:45:00',
  },
  {
    id: 'n5',
    title: 'Mid-sem feedback window closes Friday',
    body: 'Submit your faculty feedback before Friday — it takes less than 2 minutes per subject.',
    category: 'admin',
    postedAt: '2026-05-12T08:00:00',
  },
]

export type Task = {
  id: string
  title: string
  due: string
  done: boolean
  priority: 'low' | 'medium' | 'high'
}

export const tasks: Task[] = [
  {
    id: 't1',
    title: 'Submit AES-128 cryptography report',
    due: 'Today',
    done: false,
    priority: 'high',
  },
  {
    id: 't2',
    title: 'Revise CFS vs. CFS scheduling notes',
    due: 'Today',
    done: false,
    priority: 'medium',
  },
  {
    id: 't3',
    title: 'Pay semester fee instalment',
    due: 'Tomorrow',
    done: false,
    priority: 'high',
  },
  { id: 't4', title: 'Borrow Tanenbaum reference book', due: 'Wed', done: true, priority: 'low' },
  {
    id: 't5',
    title: 'Stand-up with hackathon team',
    due: 'Wed 6 PM',
    done: false,
    priority: 'medium',
  },
]

export type WeeklySlot = {
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat'
  start: string
  end: string
  subject: string
  faculty: string
  room: string
  type: 'lecture' | 'lab' | 'tutorial' | 'break'
}

export const weeklySchedule: WeeklySlot[] = [
  {
    day: 'Mon',
    start: '09:00',
    end: '10:00',
    subject: 'System Programming',
    faculty: 'Dr. Anjali Rao',
    room: '301',
    type: 'lecture',
  },
  {
    day: 'Mon',
    start: '10:00',
    end: '11:00',
    subject: 'Cryptography & Sec.',
    faculty: 'Prof. Vikram Joshi',
    room: '301',
    type: 'lecture',
  },
  {
    day: 'Mon',
    start: '11:15',
    end: '13:15',
    subject: 'Sys. Programming Lab',
    faculty: 'Prof. Anjali Rao',
    room: 'Lab 4',
    type: 'lab',
  },
  {
    day: 'Mon',
    start: '14:00',
    end: '15:00',
    subject: 'AI & Soft Computing',
    faculty: 'Prof. Rahul Iyer',
    room: '305',
    type: 'lecture',
  },

  {
    day: 'Tue',
    start: '09:00',
    end: '10:00',
    subject: 'Mobile Computing',
    faculty: 'Dr. Neha Sharma',
    room: '302',
    type: 'lecture',
  },
  {
    day: 'Tue',
    start: '10:00',
    end: '11:00',
    subject: 'Cloud Computing',
    faculty: 'Dr. Sara Khan',
    room: '302',
    type: 'lecture',
  },
  {
    day: 'Tue',
    start: '11:15',
    end: '13:15',
    subject: 'Cryptography Lab',
    faculty: 'Prof. Vikram Joshi',
    room: 'Lab 2',
    type: 'lab',
  },
  {
    day: 'Tue',
    start: '14:00',
    end: '15:00',
    subject: 'AI & Soft Computing',
    faculty: 'Prof. Rahul Iyer',
    room: '305',
    type: 'lecture',
  },

  {
    day: 'Wed',
    start: '09:00',
    end: '10:00',
    subject: 'System Programming',
    faculty: 'Dr. Anjali Rao',
    room: '301',
    type: 'lecture',
  },
  {
    day: 'Wed',
    start: '10:00',
    end: '11:00',
    subject: 'Mobile Computing',
    faculty: 'Dr. Neha Sharma',
    room: '302',
    type: 'lecture',
  },
  {
    day: 'Wed',
    start: '11:15',
    end: '12:15',
    subject: 'Mentoring Hour',
    faculty: 'Dr. Sara Khan',
    room: '102',
    type: 'tutorial',
  },
  {
    day: 'Wed',
    start: '14:00',
    end: '16:00',
    subject: 'Mobile Computing Lab',
    faculty: 'Dr. Neha Sharma',
    room: 'Lab 3',
    type: 'lab',
  },

  {
    day: 'Thu',
    start: '09:00',
    end: '10:00',
    subject: 'Cloud Computing',
    faculty: 'Dr. Sara Khan',
    room: '302',
    type: 'lecture',
  },
  {
    day: 'Thu',
    start: '10:00',
    end: '11:00',
    subject: 'Cryptography & Sec.',
    faculty: 'Prof. Vikram Joshi',
    room: '301',
    type: 'lecture',
  },
  {
    day: 'Thu',
    start: '11:15',
    end: '13:15',
    subject: 'Cloud Lab',
    faculty: 'Dr. Sara Khan',
    room: 'Lab 1',
    type: 'lab',
  },

  {
    day: 'Fri',
    start: '09:00',
    end: '10:00',
    subject: 'AI & Soft Computing',
    faculty: 'Prof. Rahul Iyer',
    room: '305',
    type: 'lecture',
  },
  {
    day: 'Fri',
    start: '10:00',
    end: '11:00',
    subject: 'System Programming',
    faculty: 'Dr. Anjali Rao',
    room: '301',
    type: 'lecture',
  },
  {
    day: 'Fri',
    start: '11:15',
    end: '13:15',
    subject: 'AI Lab',
    faculty: 'Prof. Rahul Iyer',
    room: 'Lab 5',
    type: 'lab',
  },
  {
    day: 'Fri',
    start: '14:00',
    end: '15:00',
    subject: 'Tutorial',
    faculty: 'Class teacher',
    room: '301',
    type: 'tutorial',
  },

  {
    day: 'Sat',
    start: '09:00',
    end: '12:00',
    subject: 'Project Review',
    faculty: 'Mentor pool',
    room: 'Seminar Hall',
    type: 'tutorial',
  },
]

export type NoteEntry = {
  id: string
  title: string
  subject: string
  size: string
  uploadedBy: string
  uploadedAt: string
  pages: number
  type: 'pdf' | 'doc' | 'slides'
}

export const notes: NoteEntry[] = [
  {
    id: 'note1',
    title: 'Lex & Yacc cheat-sheet',
    subject: 'System Programming',
    size: '1.2 MB',
    uploadedBy: 'Aarav Mehta',
    uploadedAt: '2026-05-12',
    pages: 6,
    type: 'pdf',
  },
  {
    id: 'note2',
    title: 'AES round-by-round walkthrough',
    subject: 'Cryptography & Sec.',
    size: '2.8 MB',
    uploadedBy: 'Riya Kapoor',
    uploadedAt: '2026-05-10',
    pages: 14,
    type: 'pdf',
  },
  {
    id: 'note3',
    title: 'Genetic algorithms — slides',
    subject: 'AI & Soft Computing',
    size: '4.5 MB',
    uploadedBy: 'Prof. Rahul Iyer',
    uploadedAt: '2026-05-08',
    pages: 32,
    type: 'slides',
  },
  {
    id: 'note4',
    title: 'Android sensor APIs reference',
    subject: 'Mobile Computing',
    size: '0.8 MB',
    uploadedBy: 'Aarav Mehta',
    uploadedAt: '2026-05-07',
    pages: 4,
    type: 'doc',
  },
  {
    id: 'note5',
    title: 'AWS networking primer',
    subject: 'Cloud Computing',
    size: '3.1 MB',
    uploadedBy: 'Karan Shah',
    uploadedAt: '2026-05-05',
    pages: 22,
    type: 'pdf',
  },
  {
    id: 'note6',
    title: 'Number theory revision sheet',
    subject: 'Cryptography & Sec.',
    size: '0.5 MB',
    uploadedBy: 'Aarav Mehta',
    uploadedAt: '2026-05-03',
    pages: 3,
    type: 'pdf',
  },
  {
    id: 'note7',
    title: 'CPU scheduling algorithms',
    subject: 'System Programming',
    size: '1.7 MB',
    uploadedBy: 'Sahil Joshi',
    uploadedAt: '2026-05-02',
    pages: 11,
    type: 'pdf',
  },
  {
    id: 'note8',
    title: 'IPC and signals — slides',
    subject: 'System Programming',
    size: '5.0 MB',
    uploadedBy: 'Dr. Anjali Rao',
    uploadedAt: '2026-04-30',
    pages: 28,
    type: 'slides',
  },
]

export type Complaint = {
  id: string
  subject: string
  category: 'hostel' | 'academic' | 'infrastructure' | 'mess' | 'other'
  status: 'open' | 'in-progress' | 'resolved' | 'closed'
  priority: 'low' | 'medium' | 'high'
  raisedAt: string
  lastUpdate: string
  description: string
  responses: number
}

export const complaints: Complaint[] = [
  {
    id: 'CMP-2031',
    subject: 'Wi-Fi disconnects in Block C',
    category: 'infrastructure',
    status: 'in-progress',
    priority: 'high',
    raisedAt: '2026-05-15T11:20:00',
    lastUpdate: '2026-05-16T09:00:00',
    description: 'Wi-Fi keeps dropping every 10 minutes in rooms 401-415 of Block C since Monday.',
    responses: 3,
  },
  {
    id: 'CMP-2030',
    subject: 'Mess menu repeating',
    category: 'mess',
    status: 'open',
    priority: 'medium',
    raisedAt: '2026-05-14T19:40:00',
    lastUpdate: '2026-05-14T19:40:00',
    description: 'The same menu is being repeated for breakfast 4 days a week.',
    responses: 0,
  },
  {
    id: 'CMP-2029',
    subject: 'Lab 4 projector not working',
    category: 'infrastructure',
    status: 'resolved',
    priority: 'medium',
    raisedAt: '2026-05-10T14:00:00',
    lastUpdate: '2026-05-12T16:30:00',
    description: 'Projector in Lab 4 has stopped responding to HDMI input.',
    responses: 4,
  },
  {
    id: 'CMP-2028',
    subject: 'Re-evaluation form lost in transit',
    category: 'academic',
    status: 'closed',
    priority: 'low',
    raisedAt: '2026-04-29T10:10:00',
    lastUpdate: '2026-05-04T11:00:00',
    description: 'Submitted re-evaluation form on 25 Apr but it has not been logged.',
    responses: 6,
  },
  {
    id: 'CMP-2027',
    subject: 'Hot water not available in mornings',
    category: 'hostel',
    status: 'in-progress',
    priority: 'high',
    raisedAt: '2026-04-26T07:55:00',
    lastUpdate: '2026-05-15T10:30:00',
    description: 'Geyser in Block C has not been working before 8 AM since 22 Apr.',
    responses: 2,
  },
]

export type Notification = {
  id: string
  title: string
  body: string
  type: 'attendance' | 'assignment' | 'exam' | 'announcement' | 'complaint'
  unread: boolean
  receivedAt: string
}

export const notifications: Notification[] = [
  {
    id: 'no1',
    title: 'Cloud Computing attendance below 75%',
    body: 'You have attended 20 of 36 classes (55%). Improve attendance to remain eligible for exams.',
    type: 'attendance',
    unread: true,
    receivedAt: '2026-05-16T08:30:00',
  },
  {
    id: 'no2',
    title: 'Assignment submitted: Genetic algorithm for TSP',
    body: 'Your submission has been recorded. Awaiting evaluation.',
    type: 'assignment',
    unread: true,
    receivedAt: '2026-05-15T22:14:00',
  },
  {
    id: 'no3',
    title: 'Reminder — System Programming exam in 5 days',
    body: 'Your exam is on 21 May, 10:00 AM at Hall A · 312.',
    type: 'exam',
    unread: true,
    receivedAt: '2026-05-15T07:00:00',
  },
  {
    id: 'no4',
    title: 'Complaint update — CMP-2031',
    body: 'Network team replied: a new access point will be installed by Friday.',
    type: 'complaint',
    unread: true,
    receivedAt: '2026-05-14T18:21:00',
  },
  {
    id: 'no5',
    title: 'New announcement — Hackathon registration',
    body: 'VESIT Hackfest 2026 registration is now open. Submit your team by 18 May.',
    type: 'announcement',
    unread: true,
    receivedAt: '2026-05-14T10:30:00',
  },
  {
    id: 'no6',
    title: 'Grade released — AWS EC2 deployment report',
    body: 'You have been awarded grade A. Detailed feedback available on the assignment page.',
    type: 'assignment',
    unread: false,
    receivedAt: '2026-05-12T13:10:00',
  },
  {
    id: 'no7',
    title: 'Library book due tomorrow',
    body: '"Operating Systems — Tanenbaum" is due on 17 May. Renew or return to avoid fine.',
    type: 'announcement',
    unread: false,
    receivedAt: '2026-05-11T09:00:00',
  },
]

// Performance series for the dashboard chart
// Each entry represents a fortnightly check-in.
export const performanceSeries = [
  { week: 'W1', attendance: 84, score: 72 },
  { week: 'W2', attendance: 86, score: 75 },
  { week: 'W3', attendance: 81, score: 78 },
  { week: 'W4', attendance: 88, score: 80 },
  { week: 'W5', attendance: 90, score: 82 },
  { week: 'W6', attendance: 87, score: 84 },
  { week: 'W7', attendance: 92, score: 86 },
  { week: 'W8', attendance: 89, score: 88 },
]

export type FaqItem = { q: string; a: string }

export const faqs: FaqItem[] = [
  {
    q: 'Do I need separate logins for each module?',
    a: 'No. One college account unlocks every section — attendance, assignments, complaints, timetable and more.',
  },
  {
    q: 'Will my college see my data?',
    a: 'Only your authorised faculty and admin staff see academic data. Personal preferences stay on your device.',
  },
  {
    q: 'Can I use this on my phone?',
    a: 'Absolutely. The entire experience is responsive and works beautifully from 360px upwards.',
  },
  {
    q: 'Is there a dark mode?',
    a: 'Yes — light, dark and system-aware modes ship by default. Toggle from the topbar in any page.',
  },
  {
    q: 'How fresh is my attendance data?',
    a: 'Attendance is updated when your faculty marks it in the app, and you can refresh the page any time to see the latest records.',
  },
]
