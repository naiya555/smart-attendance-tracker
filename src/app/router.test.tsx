import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { routes } from '@/app/router'
import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context'

const noop = async () => {}

const signedIn: AuthContextValue = {
  status: 'signed_in',
  user: { id: 'user-1', email: 'student@example.com' },
  profile: null,
  signUp: async () => ({ needsEmailConfirmation: false }),
  signIn: noop,
  signOut: noop,
  requestPasswordReset: noop,
  updatePassword: noop,
  refreshProfile: noop,
}

const screenPaths = [
  '/auth',
  '/auth/reset',
  '/profile',
  '/dashboard',
  '/subjects',
  '/timetable',
  '/timetable/upload',
  '/attendance',
  '/attendance/2026-01-15',
  '/calendar',
  '/groups',
  '/reviews/15-day',
  '/reviews/monthly',
  '/reviews/semester',
  '/reports/end-term',
  '/notifications',
  '/settings',
]

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthContext.Provider value={signedIn}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
}

describe('routes', () => {
  it.each(screenPaths)('renders a screen at %s', (path) => {
    renderAt(path)

    const heading = screen.getAllByRole('heading', { level: 1 })[0]
    expect(heading).toBeDefined()
    expect(heading?.textContent?.length ?? 0).toBeGreaterThan(0)
  })

  it('sends a signed-out visitor to the sign-in screen', () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/dashboard'] })
    render(
      <AuthContext.Provider value={{ ...signedIn, status: 'signed_out', user: null }}>
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sign in')
    expect(router.state.location.pathname).toBe('/auth')
  })

  it('shows the session check while loading', () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/dashboard'] })
    render(
      <AuthContext.Provider value={{ ...signedIn, status: 'loading', user: null }}>
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    )

    expect(screen.getByRole('status').textContent).toContain('Checking your session')
  })
})
