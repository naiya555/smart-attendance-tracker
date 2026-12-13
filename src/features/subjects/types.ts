/** Row shape of `public.subjects` (see supabase/migrations/0002_academics.sql). */
export type Subject = {
  id: string
  user_id: string
  semester_id: string
  name: string
  code: string
  faculty_name: string
  color_hex: string
  custom_target_pct: number | null
  archived_at: string | null
  created_at: string
  updated_at: string
}
