import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom'

export function RouteError() {
  const error = useRouteError()
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Unknown error'

  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-lg font-semibold">This screen failed to load</h1>
      <p className="mt-2 text-sm text-ink-muted">{message}</p>
      <Link
        to="/dashboard"
        className="mt-6 inline-block text-sm font-medium text-brand-700"
      >
        Back to dashboard
      </Link>
    </div>
  )
}
