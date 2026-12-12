import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Settings,
  Upload,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  /** Shown in the phone bottom bar. */
  primary?: boolean
}

export const navItems: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, primary: true },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck, primary: true },
  { to: '/timetable', label: 'Timetable', icon: CalendarDays, primary: true },
  { to: '/reviews/15-day', label: 'Reviews', icon: ClipboardList, primary: true },
  { to: '/settings', label: 'Settings', icon: Settings, primary: true },
  { to: '/subjects', label: 'Subjects', icon: BookOpen },
  { to: '/timetable/upload', label: 'Timetable upload', icon: Upload },
  { to: '/calendar', label: 'Holidays & events', icon: CalendarRange },
  { to: '/groups', label: 'Class groups', icon: Users },
  { to: '/reviews/monthly', label: 'Monthly reviews', icon: BarChart3 },
  { to: '/reviews/semester', label: 'Semester review', icon: GraduationCap },
  { to: '/reports/end-term', label: 'End-term report', icon: FileText },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/profile', label: 'Profile', icon: User },
]

export const primaryNav = navItems.filter((item) => item.primary)
