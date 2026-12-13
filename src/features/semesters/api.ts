import { getSupabase } from '@/lib/supabase'
import type { Semester } from '@/features/semesters/types'

export type SemesterInput = {
  name: string
  academic_year: string
  start_date: string
  end_date: string
}

export async function fetchSemesters(userId: string): Promise<Semester[]> {
  const { data, error } = await getSupabase()
    .from('semesters')
    .select('*')
    .eq('user_id', userId)
    .order('start_date', { ascending: false })

  if (error) throw error
  return (data ?? []) as Semester[]
}

/**
 * Creates the semester. The first one becomes active at once, so a new student
 * never lands on an empty active semester.
 */
export async function createSemester(
  userId: string,
  input: SemesterInput,
  isFirst: boolean,
): Promise<Semester> {
  const { data, error } = await getSupabase()
    .from('semesters')
    .insert({ ...input, user_id: userId, is_active: false })
    .select('*')
    .single()

  if (error) throw error

  const created = data as Semester
  if (!isFirst) return created

  return await activateSemester(created.id)
}

export async function updateSemester(
  semesterId: string,
  input: SemesterInput,
): Promise<Semester> {
  const { data, error } = await getSupabase()
    .from('semesters')
    .update(input)
    .eq('id', semesterId)
    .select('*')
    .single()

  if (error) throw error
  return data as Semester
}

/** One call switches the active flag, the other semesters and the profile pointer. */
export async function activateSemester(semesterId: string): Promise<Semester> {
  const { data, error } = await getSupabase().rpc('activate_semester', {
    p_semester_id: semesterId,
  })

  if (error) throw error
  return data as Semester
}
