import { CalendarDays } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function TimetablePage() {
  return (
    <Screen>
      <PageHeader
        title="Timetable"
        description="Weekly slots per subject: day, start, end, room and sequence."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={CalendarDays}
        title="No timetable yet"
        description="Add slots by hand, or upload a timetable and confirm the rows before they are saved."
      />
    </Screen>
  )
}
