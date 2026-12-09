import {
  LayoutDashboard,
  CalendarCheck,
  ClipboardList,
  FileText,
  MessageSquareWarning,
  CalendarRange,
  Bell,
  User,
  Settings,
  type LucideIcon,
} from 'lucide-react'

export type NavBadgeKey = 'pendingAssignments' | 'unreadNotifications'

export type NavItem = {
  title: string
  href: string
  icon: LucideIcon
  /** Resolved from live shell data by the layout — never hardcoded. */
  badgeKey?: NavBadgeKey
  description?: string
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
