import { getSupabase } from '@/lib/supabase'
import type { Subject } from '@/features/subjects/types'

export type SubjectInput = {
  name: string
  code: string
  faculty_name: string
  color_hex: string
  custom_target_pct: number | null
}

/** Every subject of one semester, archived ones included: the screen groups them. */
export async function fetchSubjects(semesterId: string): Promise<Subject[]> {
  const { data, error } = await getSupabase()
    .from('subjects')
    .select('*')
    .eq('semester_id', semesterId)
    .order('name', { ascending: true })

  if (error) throw error
  return (data ?? []) as Subject[]
}

export async function createSubject(
  userId: string,
  semesterId: string,
  input: SubjectInput,
): Promise<Subject> {
  const { data, error } = await getSupabase()
    .from('subjects')
    .insert({ ...input, user_id: userId, semester_id: semesterId })
    .select('*')
    .single()

  if (error) throw error
  return data as Subject
}

export async function updateSubject(
  subjectId: string,
  input: SubjectInput,
): Promise<Subject> {
  const { data, error } = await getSupabase()
    .from('subjects')
    .update(input)
    .eq('id', subjectId)
    .select('*')
    .single()

  if (error) throw error
  return data as Subject
}

/** Archive keeps the subject and its lectures; restore brings it back. */
export async function setSubjectArchived(
  subjectId: string,
  archived: boolean,
): Promise<Subject> {
  const { data, error } = await getSupabase()
    .from('subjects')
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq('id', subjectId)
    .select('*')
    .single()

  if (error) throw error
  return data as Subject
}
