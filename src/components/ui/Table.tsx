import { cn } from '@/lib/cn'

export type Column<T> = {
  key: string
  header: string
  /** Right-align numeric columns. */
  align?: 'left' | 'right'
  render: (row: T) => React.ReactNode
}

export function Table<T>({
  columns,
  rows,
  getRowId,
  caption,
  emptyMessage = 'No rows',
  className,
}: {
  columns: Column<T>[]
  rows: T[]
  getRowId: (row: T) => string
  caption?: string
  emptyMessage?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        'overflow-x-auto rounded-card border border-line bg-surface',
        className,
      )}
    >
      <table className="w-full border-collapse text-sm">
        {caption ? (
          <caption className="p-3 text-left text-xs text-ink-muted">{caption}</caption>
        ) : null}
        <thead>
          <tr className="border-b border-line bg-surface-muted/60">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'whitespace-nowrap px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted',
                  column.align === 'right' ? 'text-right' : 'text-left',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-3 py-8 text-center text-sm text-ink-muted"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={getRowId(row)} className="border-b border-line last:border-0">
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      'px-3 py-2.5 align-middle',
                      column.align === 'right' ? 'text-right tabular-nums' : 'text-left',
                    )}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
