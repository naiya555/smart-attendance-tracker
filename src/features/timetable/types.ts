/** Row shape of `public.timetables` (see supabase/migrations/0002_academics.sql). */
export type TimetableSlot = {
  id: string
  user_id: string
  semester_id: string
  class_id: string | null
  subject_id: string | null
  subject_name_snapshot: string
  subject_code_snapshot: string
  faculty_name: string
  day_of_week: number
  start_time: string
  end_time: string
  classroom: string | null
  lecture_sequence: number
  is_shared_template: boolean
  is_active: boolean
  created_at: string
  updated_at: string
}
