export function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-1 text-sm text-ink-muted">{description}</p>
        ) : null}
      </div>
      {action}
    </header>
  )
}

/** Layout wrapper every screen uses, so spacing is identical on all 15. */
export function Screen({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return <div className={className ?? 'mx-auto w-full max-w-5xl'}>{children}</div>
}
