import { CalendarCheck } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function AttendancePage() {
  return (
    <Screen>
      <PageHeader
        title="Daily attendance"
        description="Mark present, absent, cancelled or no lecture. Unmarked lectures stay pending."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={CalendarCheck}
        title="No lectures for this day"
        description="Lectures appear here from your timetable. Nothing is marked automatically: a lecture with no record counts as pending, not present."
      />
    </Screen>
  )
}
