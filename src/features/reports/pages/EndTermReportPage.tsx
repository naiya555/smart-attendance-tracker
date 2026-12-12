import { FileText } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function EndTermReportPage() {
  return (
    <Screen>
      <PageHeader
        title="End-term report"
        description="Report card for the semester, exported as PDF and Excel from the same totals."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={FileText}
        title="Nothing to export yet"
        description="The report uses your confirmed attendance records. Export buttons turn on when the semester has counted lectures."
      />
    </Screen>
  )
}
