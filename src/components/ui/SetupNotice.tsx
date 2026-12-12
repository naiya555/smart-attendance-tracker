export function SetupNotice({
  missing,
}: {
  missing: string[]
}) {
  if (missing.length === 0) return null

  return (
    <div className="mb-5 rounded-card border border-warning/40 bg-warning/10 p-4 text-sm">
      <p className="font-medium">Supabase is not connected yet.</p>
      <p className="mt-1 text-ink-muted">
        Add {missing.join(' and ')} to <code className="font-mono text-xs">.env</code>, then
        restart the dev server. Data screens stay empty until then.
      </p>
    </div>
  )
}
