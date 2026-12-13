/** The seven statuses allowed by `public.attendance` (see 0002_academics.sql). */
export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'cancelled'
  | 'holiday'
  | 'college_event'
  | 'no_lecture_scheduled'
  | 'extra_lecture'

/** Row shape of `public.lectures`. */
export type LectureRow = {
  id: string
  user_id: string
  semester_id: string
  timetable_id: string | null
  subject_id: string
  lecture_date: string
  start_time: string
  end_time: string
  classroom: string | null
  is_extra: boolean
  is_cancelled_override: boolean
  conducted_during_event: boolean
  notes: string | null
  created_at: string
  updated_at: string
}

/** Row shape of `public.attendance`. One row per user and lecture. */
export type AttendanceRow = {
  id: string
  user_id: string
  lecture_id: string
  status: AttendanceStatus
  remarks: string | null
  source: 'web' | 'android' | 'offline_replay'
  marked_at: string
  updated_at: string
}

/** A lecture for one day, with its subject names and its mark, if any. */
export type DayLecture = LectureRow & {
  attendance: AttendanceRow | null
  subject_name: string
  subject_code: string
  color_hex: string
}

/** Row shape of `public.attendance_audit_logs`. Written by trigger only. */
export type AuditRow = {
  id: string
  attendance_id: string | null
  user_id: string
  lecture_id: string
  action: 'insert' | 'update' | 'delete'
  previous_status: AttendanceStatus | null
  new_status: AttendanceStatus | null
  previous_remarks: string | null
  new_remarks: string | null
  changed_by: string | null
  changed_at: string
}

export type ExtraLectureInput = {
  subjectId: string
  startTime: string
  endTime: string
  classroom: string
  notes: string
}
