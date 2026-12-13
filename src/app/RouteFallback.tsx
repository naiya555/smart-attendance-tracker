/**
 * Shown while a lazily loaded screen chunk downloads. It keeps the shell in
 * place, so the sidebar and the bottom tabs do not flicker.
 */
export function RouteFallback() {
  return (
    <div className="mx-auto w-full max-w-5xl" role="status" aria-live="polite">
      <div className="h-7 w-40 animate-pulse rounded-md bg-surface-muted" />
      <div className="mt-2 h-4 w-64 animate-pulse rounded bg-surface-muted" />
      <div className="mt-6 h-40 w-full animate-pulse rounded-card bg-surface-muted" />
      <span className="sr-only">Loading the screen…</span>
    </div>
  )
}
