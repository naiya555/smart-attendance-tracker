import { BarChart3 } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function MonthlyReviewsPage() {
  return (
    <Screen>
      <PageHeader
        title="Monthly reviews"
        description="Month-by-month attendance with subject breakdown and safe absences."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={BarChart3}
        title="No months to review yet"
        description="Mark attendance first. Each month then shows its own totals and a comparison with the previous month."
      />
    </Screen>
  )
}
