import { Settings } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function SettingsPage() {
  return (
    <Screen>
      <PageHeader
        title="Settings"
        description="Target percentage, warning thresholds, reminders, sync state and account."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={Settings}
        title="Settings load after sign-in"
        description="The default target is 80% and the warning threshold is below it. You can change both, plus reminder timing."
      />
    </Screen>
  )
}
