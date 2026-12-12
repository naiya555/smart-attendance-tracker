import { cn } from '@/lib/cn'

export function Progress({
  value,
  max = 100,
  label,
  className,
}: {
  value: number
  max?: number
  label?: string
  className?: string
}) {
  const safeMax = max <= 0 ? 100 : max
  const percent = Math.min(100, Math.max(0, (value / safeMax) * 100))

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={value}
      aria-label={label}
      className={cn(
        'h-2 w-full overflow-hidden rounded-full bg-surface-muted',
        className,
      )}
    >
      <div
        className="h-full rounded-full bg-brand-500 transition-[width]"
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-line/70', className)} />
}
