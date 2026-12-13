import { cn } from '@/lib/cn'

/** Time field. Value format: `HH:mm` (24-hour, seconds optional). */
export function TimeInput({
  id,
  label,
  hint,
  error,
  className,
  ...props
}: {
  id: string
  label: string
  hint?: string | undefined
  error?: string | undefined
  className?: string | undefined
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="time"
        step={60}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(
          'h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink tabular-nums focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:bg-surface-muted',
          error && 'border-danger',
          className,
        )}
        {...props}
      />
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
