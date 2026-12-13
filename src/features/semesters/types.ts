/** Row shape of `public.semesters` (see supabase/migrations/0001_foundation.sql). */
export type Semester = {
  id: string
  user_id: string
  name: string
  academic_year: string
  start_date: string
  end_date: string
  is_active: boolean
  created_at: string
  updated_at: string
}
