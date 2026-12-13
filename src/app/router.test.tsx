import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { ToastProvider } from '@/components/ui/Toast'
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

function renderAt(path: string, auth: AuthContextValue = signedIn) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )

  return router
}

describe('routes', () => {
  it.each(screenPaths)('renders a screen at %s', async (path) => {
    renderAt(path)

    // Each screen is a lazy chunk, so wait for the import to settle. The limit
    // is generous because the chunks load in parallel with other test files.
    const headings = await screen.findAllByRole(
      'heading',
      { level: 1 },
      { timeout: 5000 },
    )
    expect(headings[0]).toBeDefined()
    expect(headings[0]?.textContent?.length ?? 0).toBeGreaterThan(0)
  })

  it('sends a signed-out visitor to the sign-in screen', async () => {
    const router = renderAt('/dashboard', {
      ...signedIn,
      status: 'signed_out',
      user: null,
    })

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Sign in')
    expect(router.state.location.pathname).toBe('/auth')
  })

  it('shows the session check while loading', () => {
    renderAt('/dashboard', { ...signedIn, status: 'loading', user: null })

    expect(screen.getByRole('status').textContent).toContain('Checking your session')
  })
})
