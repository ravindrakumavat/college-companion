import {
  LayoutDashboard,
  CalendarCheck,
  ClipboardList,
  FileText,
  Megaphone,
  MessageSquareWarning,
  CalendarRange,
  Bell,
  User,
  Users,
  Settings,
  type LucideIcon,
} from 'lucide-react'

export type NavBadgeKey = 'pendingAssignments' | 'unreadNotifications' | 'lecturesToMark'

export type NavItem = {
  title: string
  href: string
  icon: LucideIcon
  /** Resolved from live shell data by the layout — never hardcoded. */
  badgeKey?: NavBadgeKey
  description?: string
  /** When true, only an exact path match counts as active (needed
   * for /faculty: every faculty page starts with /faculty/). */
  exact?: boolean
}

export const primaryNav: NavItem[] = [
  {
    title: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
    description: 'Overview of your day',
  },
  {
    title: 'Attendance',
    href: '/attendance',
    icon: CalendarCheck,
    description: 'Subject-wise attendance',
  },
  {
    title: 'Assignments',
    href: '/assignments',
    icon: ClipboardList,
    badgeKey: 'pendingAssignments',
    description: 'Pending submissions',
  },
  {
    title: 'Notes',
    href: '/notes',
    icon: FileText,
    description: 'Library and uploads',
  },
  {
    title: 'Complaints',
    href: '/complaints',
    icon: MessageSquareWarning,
    description: 'Tickets and feedback',
  },
  {
    title: 'Timetable',
    href: '/timetable',
    icon: CalendarRange,
    description: 'Weekly schedule',
  },
  {
    title: 'Notifications',
    href: '/notifications',
    icon: Bell,
    badgeKey: 'unreadNotifications',
    description: 'Recent activity',
  },
]

export const secondaryNav: NavItem[] = [
  { title: 'Profile', href: '/profile', icon: User },
  { title: 'Settings', href: '/settings', icon: Settings },
]

// Faculty nav (Phase 2, F1). Shown instead of the student nav when
// the signed-in user is faculty or HoD (see AppSidebar). Admin and
// platform nav arrive with their slices; until then admins keep the
// student nav, as before.
export const facultyNav: NavItem[] = [
  {
    title: 'Dashboard',
    href: '/faculty',
    icon: LayoutDashboard,
    description: "Today's lectures",
    exact: true,
  },
  {
    title: 'Attendance',
    href: '/faculty/attendance',
    icon: CalendarCheck,
    badgeKey: 'lecturesToMark',
    description: 'Mark and edit sessions',
  },
  {
    title: 'Assignments',
    href: '/faculty/assignments',
    icon: ClipboardList,
    description: 'Create, grade and release',
  },
  {
    title: 'Classes',
    href: '/faculty/classes',
    icon: Users,
    description: 'Roster, risk and submissions',
  },
  {
    title: 'Notes',
    href: '/faculty/notes',
    icon: FileText,
    description: 'Publish notes for your classes',
  },
  {
    title: 'Announcements',
    href: '/faculty/announcements',
    icon: Megaphone,
    description: 'Post to a class, subject or department',
  },
]
