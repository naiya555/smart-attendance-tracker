import { Users } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function GroupsPage() {
  return (
    <Screen>
      <PageHeader
        title="Class groups"
        description="Share a timetable with your class. Attendance stays private to each student."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={Users}
        title="No class groups yet"
        description="Create a group to get an invite code, or join one with a code from a classmate. Joining always adds you as a member."
      />
    </Screen>
  )
}
