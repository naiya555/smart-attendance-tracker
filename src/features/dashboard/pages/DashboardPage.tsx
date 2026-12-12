import { LayoutDashboard } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function DashboardPage() {
  return (
    <Screen>
      <PageHeader
        title="Dashboard"
        description="Today's lectures, overall percentage and the next 15-day checkpoint."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={LayoutDashboard}
        title="No attendance yet"
        description="Add a semester, subjects and a timetable. Today's lectures and your percentage will show here. No numbers are shown until real data exists."
      />
    </Screen>
  )
}
