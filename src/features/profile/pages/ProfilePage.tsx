import { UserRound } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function ProfilePage() {
  return (
    <Screen>
      <PageHeader
        title="Profile"
        description="Name, roll number, college, department, division and active semester."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={UserRound}
        title="No profile loaded"
        description="Your profile details appear here after sign-in. Nothing is filled in by default."
      />
    </Screen>
  )
}
