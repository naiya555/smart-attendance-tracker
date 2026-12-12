import { Upload } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function TimetableUploadPage() {
  return (
    <Screen>
      <PageHeader
        title="Timetable upload"
        description="PDF, image or screenshot. You review every row before it is saved."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={Upload}
        title="No file read yet"
        description="Upload a timetable to get editable rows. Nothing is written to your timetable until you confirm the review table."
      />
    </Screen>
  )
}
