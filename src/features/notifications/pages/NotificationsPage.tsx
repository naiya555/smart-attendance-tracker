import { Bell } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function NotificationsPage() {
  return (
    <Screen>
      <PageHeader
        title="Notifications"
        description="Low attendance, review reminders and semester close alerts."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={Bell}
        title="No notifications"
        description="Alerts are created from your own thresholds and never repeat the same alert twice."
      />
    </Screen>
  )
}
