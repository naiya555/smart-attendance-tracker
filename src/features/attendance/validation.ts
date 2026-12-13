import { minutesOf } from '@/features/timetable/validation'
import type { AttendanceStatus, DayLecture } from '@/features/attendance/types'

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'brand'

export type StatusMeta = {
  value: AttendanceStatus
  label: string
  /** A shorter label for a narrow phone chip. */
  short: string
  tone: BadgeTone
  /** True when the lecture was held and should count as conducted. */
  conducted: boolean
  /** True when the student attended. */
  attended: boolean
}

export const STATUS_OPTIONS: StatusMeta[] = [
  {
    value: 'present',
    label: 'Present',
    short: 'Present',
    tone: 'success',
    conducted: true,
    attended: true,
  },
  {
    value: 'absent',
    label: 'Absent',
    short: 'Absent',
    tone: 'danger',
    conducted: true,
    attended: false,
  },
  {
    value: 'cancelled',
    label: 'Cancelled',
    short: 'Cancel',
    tone: 'warning',
    conducted: false,
    attended: false,
  },
  {
    value: 'holiday',
    label: 'Holiday',
    short: 'Holiday',
    tone: 'neutral',
    conducted: false,
    attended: false,
  },
  {
    value: 'college_event',
    label: 'College event',
    short: 'Event',
    tone: 'brand',
    conducted: false,
    attended: false,
  },
  {
    value: 'no_lecture_scheduled',
    label: 'No lecture scheduled',
    short: 'No lecture',
    tone: 'neutral',
    conducted: false,
    attended: false,
  },
  {
    value: 'extra_lecture',
    label: 'Extra lecture (held)',
    short: 'Extra',
    tone: 'brand',
    conducted: true,
    attended: true,
  },
]

export function statusMeta(status: AttendanceStatus): StatusMeta {
  return (
    STATUS_OPTIONS.find((option) => option.value === status) ??
    (STATUS_OPTIONS[0] as StatusMeta)
  )
}

/** A lecture with no attendance row is pending: never present, never absent. */
export function isPending(lecture: DayLecture): boolean {
  return lecture.attendance === null
}

export type DaySummary = {
  total: number
  pending: number
  attended: number
  conducted: number
  excused: number
  /** Null when no lecture was conducted, so no percentage is shown. */
  percentage: number | null
}

/**
 * Day totals. An unmarked lecture counts as conducted but not attended, so it
 * is not hidden from the percentage; the screen shows the pending count next
 * to it. Phase 9 replaces this helper with the full calculation engine.
 */
export function summarize(lectures: DayLecture[]): DaySummary {
  let pending = 0
  let attended = 0
  let conducted = 0
  let excused = 0

  for (const lecture of lectures) {
    if (lecture.attendance === null) {
      pending += 1
      conducted += 1
      continue
    }

    const meta = statusMeta(lecture.attendance.status)
    if (meta.attended) attended += 1
    if (meta.conducted) conducted += 1
    else excused += 1
  }

  return {
    total: lectures.length,
    pending,
    attended,
    conducted,
    excused,
    percentage: conducted > 0 ? (attended / conducted) * 100 : null,
  }
}

export function formatPercent(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

/** `yyyy-mm-dd` in the user's own time zone, not UTC. */
export function isoDateOf(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function todayIso(): string {
  return isoDateOf(new Date())
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year = '', month = '', day = ''] = value.split('-')
  const date = new Date(Number(year), Number(month) - 1, Number(day))
  return isoDateOf(date) === value
}

export function shiftIsoDate(value: string, days: number): string {
  const [year = '1970', month = '1', day = '1'] = value.split('-')
  const date = new Date(Number(year), Number(month) - 1, Number(day))
  date.setDate(date.getDate() + days)
  return isoDateOf(date)
}

export function prettyDate(value: string): string {
  if (!isValidIsoDate(value)) return value
  const [year = '1970', month = '1', day = '1'] = value.split('-')
  const date = new Date(Number(year), Number(month) - 1, Number(day))
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** A new extra lecture is valid when its times read and run forwards. */
export function extraLectureProblem(input: {
  subjectId: string
  startTime: string
  endTime: string
}): string | null {
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/
  if (input.subjectId.trim().length === 0) return 'Choose a subject'
  if (!clock.test(input.startTime)) return 'Pick a start time'
  if (!clock.test(input.endTime)) return 'Pick an end time'
  if (minutesOf(input.endTime) <= minutesOf(input.startTime)) {
    return 'The end time must be after the start time'
  }
  return null
}
