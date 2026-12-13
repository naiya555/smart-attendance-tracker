import { lazy } from 'react'

/**
 * Every screen is its own chunk. The shell, the router and the auth check stay
 * in the main chunk, so the first paint is fast and a screen downloads only
 * when it is opened.
 */
export const AuthPage = lazy(() =>
  import('@/features/auth/pages/AuthPage').then((m) => ({ default: m.AuthPage })),
)
export const DashboardPage = lazy(() =>
  import('@/features/dashboard/pages/DashboardPage').then((m) => ({
    default: m.DashboardPage,
  })),
)
export const ProfilePage = lazy(() =>
  import('@/features/profile/pages/ProfilePage').then((m) => ({
    default: m.ProfilePage,
  })),
)
export const SubjectsPage = lazy(() =>
  import('@/features/subjects/pages/SubjectsPage').then((m) => ({
    default: m.SubjectsPage,
  })),
)
export const TimetablePage = lazy(() =>
  import('@/features/timetable/pages/TimetablePage').then((m) => ({
    default: m.TimetablePage,
  })),
)
export const TimetableUploadPage = lazy(() =>
  import('@/features/timetableUpload/pages/TimetableUploadPage').then((m) => ({
    default: m.TimetableUploadPage,
  })),
)
export const AttendancePage = lazy(() =>
  import('@/features/attendance/pages/AttendancePage').then((m) => ({
    default: m.AttendancePage,
  })),
)
export const CalendarPage = lazy(() =>
  import('@/features/calendar/pages/CalendarPage').then((m) => ({
    default: m.CalendarPage,
  })),
)
export const GroupsPage = lazy(() =>
  import('@/features/groups/pages/GroupsPage').then((m) => ({ default: m.GroupsPage })),
)
export const FifteenDayReviewsPage = lazy(() =>
  import('@/features/reviews/pages/FifteenDayReviewsPage').then((m) => ({
    default: m.FifteenDayReviewsPage,
  })),
)
export const MonthlyReviewsPage = lazy(() =>
  import('@/features/reviews/pages/MonthlyReviewsPage').then((m) => ({
    default: m.MonthlyReviewsPage,
  })),
)
export const SemesterReviewPage = lazy(() =>
  import('@/features/reviews/pages/SemesterReviewPage').then((m) => ({
    default: m.SemesterReviewPage,
  })),
)
export const EndTermReportPage = lazy(() =>
  import('@/features/reports/pages/EndTermReportPage').then((m) => ({
    default: m.EndTermReportPage,
  })),
)
export const NotificationsPage = lazy(() =>
  import('@/features/notifications/pages/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
)
export const SettingsPage = lazy(() =>
  import('@/features/settings/pages/SettingsPage').then((m) => ({
    default: m.SettingsPage,
  })),
)
