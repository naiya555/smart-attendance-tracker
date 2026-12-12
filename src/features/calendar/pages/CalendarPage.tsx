import { CalendarRange } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function CalendarPage() {
  return (
    <Screen>
      <PageHeader
        title="Holidays & events"
        description="Holidays and college events that change which lectures are conducted."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={CalendarRange}
        title="No holidays or events yet"
        description="Add a holiday or event. Lectures in that window are excluded from conducted counts, unless you mark them as held during the event."
      />
    </Screen>
  )
}
