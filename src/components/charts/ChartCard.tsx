import { BarChart3 } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'

/**
 * Wraps every chart. Charts only render when real data exists, so a new
 * account never sees a made-up trend line.
 */
export function ChartCard({
  title,
  description,
  hasData,
  emptyTitle = 'No data yet',
  emptyDescription = 'Mark some attendance and this chart will fill in.',
  height = 240,
  action,
  children,
}: {
  title: string
  description?: string | undefined
  hasData: boolean
  emptyTitle?: string
  emptyDescription?: string
  height?: number
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader title={title} description={description} action={action} />
      {hasData ? (
        <div style={{ height }} className="w-full">
          {children}
        </div>
      ) : (
        <EmptyState icon={BarChart3} title={emptyTitle} description={emptyDescription} />
      )}
    </Card>
  )
}
