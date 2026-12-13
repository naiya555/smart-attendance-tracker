/** Row shape of `public.profiles` (see supabase/migrations/0001_foundation.sql). */
export type Profile = {
  id: string
  full_name: string
  roll_number: string | null
  college_name: string
  department: string
  division: string
  current_semester_id: string | null
  target_percentage: number
  created_at: string
  updated_at: string
}
