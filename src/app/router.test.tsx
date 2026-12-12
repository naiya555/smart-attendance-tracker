import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { routes } from '@/app/router'

const screenPaths = [
  '/auth',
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

describe('routes', () => {
  it.each(screenPaths)('renders a screen at %s', (path) => {
    const router = createMemoryRouter(routes, { initialEntries: [path] })

    render(<RouterProvider router={router} />)

    const heading = screen.getAllByRole('heading', { level: 1 })[0]
    expect(heading).toBeDefined()
    expect(heading?.textContent?.length ?? 0).toBeGreaterThan(0)
  })
})
