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
  UserPlus,
  Upload,
  Settings,
  Layers,
  BarChart3,
  Mail,
  Building2,
  ScrollText,
  ShieldCheck,
  Sparkles,
  CreditCard,
  ListChecks,
  Inbox,
  LifeBuoy,
  Lightbulb,
  Gauge,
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
    title: 'Companion',
    href: '/companion',
    icon: Sparkles,
    description: 'AI answers from your records',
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
  { title: 'Help', href: '/help', icon: LifeBuoy },
]

// Faculty nav (Phase 2, F1). Shown instead of the student nav when
// the signed-in user is faculty or HoD (see AppSidebar). Admin nav
// (adminNav) and platform nav arrive with their slices.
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
  {
    title: 'Companion',
    href: '/companion',
    icon: Sparkles,
    description: 'AI answers from your records',
  },
  {
    title: 'Complaints',
    href: '/faculty/complaints',
    icon: MessageSquareWarning,
    description: 'Assigned to you',
  },
]

// Admin nav (Phase 2, A1 + A2 + A3 + A4 + A5 + A6). Shown instead of the student nav
// when the signed-in user is a college admin (see AppSidebar). HoD keeps the
// faculty nav plus the Users, Structure, Timetable, Reports and Settings items
// (hodNav below) — they see those pages read-only for their department.
export const adminNav: NavItem[] = [
  {
    title: 'Dashboard',
    href: '/admin',
    icon: LayoutDashboard,
    description: 'College at a glance',
    exact: true,
  },
  {
    title: 'Setup',
    href: '/admin/setup',
    icon: ListChecks,
    description: 'Guided onboarding checklist',
  },
  {
    title: 'Structure',
    href: '/admin/structure',
    icon: Layers,
    description: 'Departments, terms, subjects',
  },
  {
    title: 'Users',
    href: '/admin/users',
    icon: Users,
    description: 'Accounts, roles and promotion',
  },
  {
    title: 'Complaints',
    href: '/admin/complaints',
    icon: MessageSquareWarning,
    description: 'Queue, SLA and escalation',
  },
  {
    title: 'Announcements',
    href: '/faculty/announcements',
    icon: Megaphone,
    description: 'College-wide announcements',
  },
  {
    title: 'Timetable',
    href: '/admin/timetable',
    icon: CalendarRange,
    description: 'Build the weekly timetable',
  },
  {
    title: 'Reports',
    href: '/admin/reports',
    icon: BarChart3,
    description: 'Attendance, complaints, assignments',
  },
  {
    title: 'Settings',
    href: '/admin/settings',
    icon: Settings,
    description: 'College policy and branding',
  },
  {
    title: 'Delivery log',
    href: '/admin/notifications',
    icon: Mail,
    description: 'Email delivery decisions',
  },
  {
    title: 'Data requests',
    href: '/admin/data-requests',
    icon: ShieldCheck,
    description: 'Export and deletion requests',
  },
  {
    title: 'Billing',
    href: '/admin/billing',
    icon: CreditCard,
    description: 'Plan, invoices and renewal',
  },
  {
    title: 'Companion',
    href: '/companion',
    icon: Sparkles,
    description: 'AI answers from your records',
  },
  {
    title: 'Import',
    href: '/admin/import',
    icon: Upload,
    description: 'CSV import',
  },
  {
    title: 'Invite',
    href: '/admin/invite',
    icon: UserPlus,
    description: 'Invite users',
  },
  {
    title: 'Feature requests',
    href: '/admin/feature-requests',
    icon: Lightbulb,
    description: 'Tell us what your college needs',
  },
]

export const hodNav: NavItem[] = [
  ...facultyNav,
  {
    title: 'Users',
    href: '/admin/users',
    icon: Users,
    description: 'Your department, read-only',
  },
  {
    title: 'Structure',
    href: '/admin/structure',
    icon: Layers,
    description: 'Your department, read-only',
  },
  {
    title: 'Timetable',
    href: '/admin/timetable',
    icon: CalendarRange,
    description: 'Your department, read-only',
  },
  {
    title: 'Reports',
    href: '/admin/reports',
    icon: BarChart3,
    description: 'Your department, read-only',
  },
  {
    title: 'Settings',
    href: '/admin/settings',
    icon: Settings,
    description: 'College settings, read-only',
  },
]

// Platform nav (Phase 2, S1). Shown instead of the student/faculty nav
// when the signed-in user is a platform super-admin (see AppSidebar).
// A super-admin never sees college pages; an impersonated session never
// sees this nav, because its identity is the target user's.
export const platformNav: NavItem[] = [
  {
    title: 'Tenants',
    href: '/platform',
    icon: Building2,
    description: 'Colleges, plans and health',
    exact: true,
  },
  {
    title: 'Signup requests',
    href: '/platform/signup-requests',
    icon: Inbox,
    description: 'Colleges asking for a pilot',
  },
  {
    title: 'Feature requests',
    href: '/platform/feature-requests',
    icon: Lightbulb,
    description: 'Grouped by requesting colleges',
  },
  {
    title: 'Pilot metrics',
    href: '/platform/metrics',
    icon: Gauge,
    description: 'Adoption, activity, resolution',
  },
  {
    title: 'Audit log',
    href: '/platform/audit',
    icon: ScrollText,
    description: 'Every action, all colleges',
  },
]
