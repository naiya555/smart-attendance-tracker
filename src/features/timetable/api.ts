import { getSupabase } from '@/lib/supabase'
import type { TimetableSlot } from '@/features/timetable/types'

export type SlotInput = {
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom: string
  lectureSequence: number
}

export type SlotSubject = {
  id: string
  name: string
  code: string
  faculty_name: string
}

export async function fetchSlots(semesterId: string): Promise<TimetableSlot[]> {
  const { data, error } = await getSupabase()
    .from('timetables')
    .select('*')
    .eq('semester_id', semesterId)
    .eq('is_active', true)
    .order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true })

  if (error) throw error
  return (data ?? []) as TimetableSlot[]
}

export async function createSlot(
  userId: string,
  semesterId: string,
  subject: SlotSubject,
  input: SlotInput,
): Promise<TimetableSlot> {
  const { data, error } = await getSupabase()
    .from('timetables')
    .insert({
      user_id: userId,
      semester_id: semesterId,
      subject_id: subject.id,
      subject_name_snapshot: subject.name,
      subject_code_snapshot: subject.code,
      faculty_name: subject.faculty_name,
      day_of_week: input.dayOfWeek,
      start_time: input.startTime,
      end_time: input.endTime,
      classroom: input.classroom.length > 0 ? input.classroom : null,
      lecture_sequence: input.lectureSequence,
    })
    .select('*')
    .single()

  if (error) throw error
  return data as TimetableSlot
}

export async function updateSlot(
  slotId: string,
  subject: SlotSubject,
  input: SlotInput,
): Promise<TimetableSlot> {
  const { data, error } = await getSupabase()
    .from('timetables')
    .update({
      subject_id: subject.id,
      subject_name_snapshot: subject.name,
      subject_code_snapshot: subject.code,
      faculty_name: subject.faculty_name,
      day_of_week: input.dayOfWeek,
      start_time: input.startTime,
      end_time: input.endTime,
      classroom: input.classroom.length > 0 ? input.classroom : null,
      lecture_sequence: input.lectureSequence,
    })
    .eq('id', slotId)
    .select('*')
    .single()

  if (error) throw error
  return data as TimetableSlot
}

/**
 * Removes the weekly slot only. Lectures already created from it keep their
 * subject and history, so attendance is not touched.
 */
export async function deleteSlot(slotId: string): Promise<void> {
  const { error } = await getSupabase().from('timetables').delete().eq('id', slotId)

  if (error) throw error
}
