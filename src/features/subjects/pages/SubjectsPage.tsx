import { BookOpen } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function SubjectsPage() {
  return (
    <Screen>
      <PageHeader
        title="Subjects"
        description="Subject code, name, faculty, colour and target percentage."
      />
      <SetupNotice missing={missingSupabaseEnv} />
      <EmptyState
        icon={BookOpen}
        title="No subjects yet"
        description="Create a subject for the active semester. Each subject keeps its own target and colour."
      />
    </Screen>
  )
}
