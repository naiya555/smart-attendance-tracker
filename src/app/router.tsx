import { Navigate, createBrowserRouter, type RouteObject } from 'react-router-dom'
import { AppShell } from '@/app/AppShell'
import { ProtectedRoute } from '@/app/ProtectedRoute'
import { RouteError } from '@/app/RouteError'
import { AuthPage } from '@/features/auth/pages/AuthPage'
import { ProfilePage } from '@/features/profile/pages/ProfilePage'
import { DashboardPage } from '@/features/dashboard/pages/DashboardPage'
import { SubjectsPage } from '@/features/subjects/pages/SubjectsPage'
import { TimetablePage } from '@/features/timetable/pages/TimetablePage'
import { TimetableUploadPage } from '@/features/timetableUpload/pages/TimetableUploadPage'
import { AttendancePage } from '@/features/attendance/pages/AttendancePage'
import { CalendarPage } from '@/features/calendar/pages/CalendarPage'
import { GroupsPage } from '@/features/groups/pages/GroupsPage'
import { FifteenDayReviewsPage } from '@/features/reviews/pages/FifteenDayReviewsPage'
import { MonthlyReviewsPage } from '@/features/reviews/pages/MonthlyReviewsPage'
import { SemesterReviewPage } from '@/features/reviews/pages/SemesterReviewPage'
import { EndTermReportPage } from '@/features/reports/pages/EndTermReportPage'
import { NotificationsPage } from '@/features/notifications/pages/NotificationsPage'
import { SettingsPage } from '@/features/settings/pages/SettingsPage'

/**
 * The single route table: 15 screens plus the redirects.
 * The two /auth screens are public; everything else sits behind ProtectedRoute.
 */
export const routes: RouteObject[] = [
  { path: '/auth', element: <AuthPage initialMode="signin" />, errorElement: <RouteError /> },
  {
    path: '/auth/reset',
    element: <AuthPage initialMode="new-password" />,
    errorElement: <RouteError />,
  },
  {
    path: '/',
    element: <ProtectedRoute />,
    errorElement: <RouteError />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'subjects', element: <SubjectsPage /> },
          { path: 'timetable', element: <TimetablePage /> },
          { path: 'timetable/upload', element: <TimetableUploadPage /> },
          { path: 'attendance', element: <AttendancePage /> },
          { path: 'attendance/:date', element: <AttendancePage /> },
          { path: 'calendar', element: <CalendarPage /> },
          { path: 'groups', element: <GroupsPage /> },
          { path: 'groups/:id', element: <GroupsPage /> },
          { path: 'reviews/15-day', element: <FifteenDayReviewsPage /> },
          { path: 'reviews/monthly', element: <MonthlyReviewsPage /> },
          { path: 'reviews/semester', element: <SemesterReviewPage /> },
          { path: 'reports/end-term', element: <EndTermReportPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <Navigate to="/dashboard" replace /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
