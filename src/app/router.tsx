import { Suspense, type ReactNode } from 'react'
import { Navigate, createBrowserRouter, type RouteObject } from 'react-router-dom'
import { AppShell } from '@/app/AppShell'
import { ProtectedRoute } from '@/app/ProtectedRoute'
import { RouteError } from '@/app/RouteError'
import { RouteFallback } from '@/app/RouteFallback'
import {
  AttendancePage,
  AuthPage,
  CalendarPage,
  DashboardPage,
  EndTermReportPage,
  FifteenDayReviewsPage,
  GroupsPage,
  MonthlyReviewsPage,
  NotificationsPage,
  ProfilePage,
  SemesterReviewPage,
  SettingsPage,
  SubjectsPage,
  TimetablePage,
  TimetableUploadPage,
} from '@/app/screens'

function screen(element: ReactNode) {
  return <Suspense fallback={<RouteFallback />}>{element}</Suspense>
}

/**
 * The single route table: 15 screens plus the redirects.
 * The two /auth screens are public; everything else sits behind ProtectedRoute.
 */
export const routes: RouteObject[] = [
  {
    path: '/auth',
    element: screen(<AuthPage initialMode="signin" />),
    errorElement: <RouteError />,
  },
  {
    path: '/auth/reset',
    element: screen(<AuthPage initialMode="new-password" />),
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
          { path: 'dashboard', element: screen(<DashboardPage />) },
          { path: 'profile', element: screen(<ProfilePage />) },
          { path: 'subjects', element: screen(<SubjectsPage />) },
          { path: 'timetable', element: screen(<TimetablePage />) },
          { path: 'timetable/upload', element: screen(<TimetableUploadPage />) },
          { path: 'attendance', element: screen(<AttendancePage />) },
          { path: 'attendance/:date', element: screen(<AttendancePage />) },
          { path: 'calendar', element: screen(<CalendarPage />) },
          { path: 'groups', element: screen(<GroupsPage />) },
          { path: 'groups/:id', element: screen(<GroupsPage />) },
          { path: 'reviews/15-day', element: screen(<FifteenDayReviewsPage />) },
          { path: 'reviews/monthly', element: screen(<MonthlyReviewsPage />) },
          { path: 'reviews/semester', element: screen(<SemesterReviewPage />) },
          { path: 'reports/end-term', element: screen(<EndTermReportPage />) },
          { path: 'notifications', element: screen(<NotificationsPage />) },
          { path: 'settings', element: screen(<SettingsPage />) },
          { path: '*', element: <Navigate to="/dashboard" replace /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
