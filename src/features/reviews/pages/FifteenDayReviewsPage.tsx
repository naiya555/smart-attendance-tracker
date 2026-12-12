import { ClipboardList } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function FifteenDayReviewsPage() {
  return (
    <Screen>
      <PageHeader
        title="15-day reviews"
        description="Present, conducted and percentage for each 15-day block of the semester."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={ClipboardList}
        title="No review periods yet"
        description="A block appears after you mark attendance in it. Percentages come from counted lectures only, never from unmarked ones."
      />
    </Screen>
  )
}
