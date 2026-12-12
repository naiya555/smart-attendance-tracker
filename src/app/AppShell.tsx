import { NavLink, Outlet } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { navItems, primaryNav } from '@/app/nav'

export function AppShell() {
  return (
    <div className="min-h-dvh md:flex">
      <aside className="hidden w-64 shrink-0 border-r border-line bg-surface md:sticky md:top-0 md:flex md:h-dvh md:flex-col">
        <div className="flex h-16 items-center gap-2 border-b border-line px-5">
          <span className="inline-flex size-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
            SA
          </span>
          <span className="text-sm font-semibold">Smart Attendance</span>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto p-2">
          <ul className="space-y-0.5">
            {navItems.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                      isActive
                        ? 'bg-brand-50 font-medium text-brand-700'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                    )
                  }
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="safe-top sticky top-0 z-10 border-b border-line bg-surface/95 backdrop-blur md:hidden">
          <div className="flex h-14 items-center gap-2 px-4">
            <span className="inline-flex size-7 items-center justify-center rounded-md bg-brand-600 text-xs font-bold text-white">
              SA
            </span>
            <span className="text-sm font-semibold">Smart Attendance</span>
          </div>
        </header>

        <main className="safe-bottom flex-1 px-4 py-5 pb-24 md:px-8 md:py-8 md:pb-8">
          <Outlet />
        </main>

        <nav
          aria-label="Primary"
          className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface md:hidden"
        >
          <ul className="grid grid-cols-5">
            {primaryNav.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    cn(
                      'flex h-16 flex-col items-center justify-center gap-1 text-[11px]',
                      isActive ? 'text-brand-700' : 'text-ink-muted',
                    )
                  }
                >
                  <Icon className="size-5" aria-hidden="true" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  )
}
