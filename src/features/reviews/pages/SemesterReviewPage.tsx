import { GraduationCap } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function SemesterReviewPage() {
  return (
    <Screen>
      <PageHeader
        title="Semester review"
        description="Semester percentage from summed counts, working days and progress over time."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={GraduationCap}
        title="No semester data yet"
        description="The semester percentage is the total present divided by the total conducted. It is not an average of monthly percentages."
      />
    </Screen>
  )
}
