import { getSupabase } from '@/lib/supabase'
import type {
  AttendanceRow,
  AttendanceStatus,
  AuditRow,
  DayLecture,
  ExtraLectureInput,
  LectureRow,
} from '@/features/attendance/types'
import type { Subject } from '@/features/subjects/types'

type SubjectSnapshot = Pick<Subject, 'id' | 'name' | 'code' | 'color_hex'>

/** Creates the timetable lectures for one date. It never marks attendance. */
export async function ensureDayLectures(
  semesterId: string,
  date: string,
): Promise<number> {
  const { data, error } = await getSupabase().rpc('ensure_lectures', {
    p_semester_id: semesterId,
    p_from: date,
    p_to: date,
  })

  if (error) throw error
  return typeof data === 'number' ? data : 0
}

/**
 * The lectures of one date with their subject names and their attendance row.
 * A lecture without a row is pending: the list never invents a status.
 */
export async function fetchDayLectures(
  semesterId: string,
  date: string,
): Promise<DayLecture[]> {
  const supabase = getSupabase()

  const { data: lectures, error } = await supabase
    .from('lectures')
    .select('*')
    .eq('semester_id', semesterId)
    .eq('lecture_date', date)
    .order('start_time', { ascending: true })

  if (error) throw error

  const rows = (lectures ?? []) as LectureRow[]
  if (rows.length === 0) return []

  const ids = rows.map((row) => row.id)

  const [attendance, subjects] = await Promise.all([
    supabase.from('attendance').select('*').in('lecture_id', ids),
    supabase
      .from('subjects')
      .select('id, name, code, color_hex')
      .eq('semester_id', semesterId),
  ])

  if (attendance.error) throw attendance.error
  if (subjects.error) throw subjects.error

  const markByLecture = new Map<string, AttendanceRow>()
  for (const mark of (attendance.data ?? []) as AttendanceRow[]) {
    markByLecture.set(mark.lecture_id, mark)
  }

  const subjectById = new Map<string, SubjectSnapshot>()
  for (const subject of (subjects.data ?? []) as SubjectSnapshot[]) {
    subjectById.set(subject.id, subject)
  }

  return rows.map((lecture) => {
    const subject = subjectById.get(lecture.subject_id)
    return {
      ...lecture,
      attendance: markByLecture.get(lecture.id) ?? null,
      subject_name: subject?.name ?? 'Unknown subject',
      subject_code: subject?.code ?? '',
      color_hex: subject?.color_hex ?? '#2563EB',
    }
  })
}

type MarkInput = {
  lectureId: string
  status: AttendanceStatus
  remarks?: string
}

/** Upsert on `(user_id, lecture_id)`: one row per lecture, edited in place. */
export async function markLecture(
  userId: string,
  input: MarkInput,
): Promise<AttendanceRow> {
  const remarks = input.remarks?.trim() ?? ''

  const { data, error } = await getSupabase()
    .from('attendance')
    .upsert(
      {
        user_id: userId,
        lecture_id: input.lectureId,
        status: input.status,
        remarks: remarks.length > 0 ? remarks : null,
        source: 'web',
      },
      { onConflict: 'user_id,lecture_id' },
    )
    .select('*')
    .single()

  if (error) throw error
  return data as AttendanceRow
}

/** Marks many lectures in one request, still one row per lecture. */
export async function markLectures(
  userId: string,
  lectureIds: string[],
  status: AttendanceStatus,
): Promise<AttendanceRow[]> {
  if (lectureIds.length === 0) return []

  const { data, error } = await getSupabase()
    .from('attendance')
    .upsert(
      lectureIds.map((lectureId) => ({
        user_id: userId,
        lecture_id: lectureId,
        status,
        remarks: null,
        source: 'web',
      })),
      { onConflict: 'user_id,lecture_id' },
    )
    .select('*')

  if (error) throw error
  return (data ?? []) as AttendanceRow[]
}

/**
 * Removes the mark and returns the lecture to pending. The audit trigger
 * records the delete, so the change is still in the history.
 */
export async function clearMark(lectureId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('attendance')
    .delete()
    .eq('lecture_id', lectureId)

  if (error) throw error
}

/** Adds a lecture that is not in the weekly timetable. */
export async function addExtraLecture(
  userId: string,
  semesterId: string,
  date: string,
  input: ExtraLectureInput,
): Promise<LectureRow> {
  const { data, error } = await getSupabase()
    .from('lectures')
    .insert({
      user_id: userId,
      semester_id: semesterId,
      subject_id: input.subjectId,
      lecture_date: date,
      start_time: input.startTime,
      end_time: input.endTime,
      classroom: input.classroom.trim().length > 0 ? input.classroom.trim() : null,
      is_extra: true,
      notes: input.notes.trim().length > 0 ? input.notes.trim() : null,
    })
    .select('*')
    .single()

  if (error) throw error
  return data as LectureRow
}

/** Removes an extra lecture and its marks (the foreign key cascades). */
export async function deleteExtraLecture(lectureId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('lectures')
    .delete()
    .eq('id', lectureId)
    .eq('is_extra', true)

  if (error) throw error
}

/** The server-recorded history of one lecture, newest first. */
export async function fetchLectureAudit(lectureId: string): Promise<AuditRow[]> {
  const { data, error } = await getSupabase()
    .from('attendance_audit_logs')
    .select('*')
    .eq('lecture_id', lectureId)
    .order('changed_at', { ascending: false })
    .limit(50)

  if (error) throw error
  return (data ?? []) as AuditRow[]
}
