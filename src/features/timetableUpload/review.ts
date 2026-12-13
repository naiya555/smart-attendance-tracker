import { minutesOf } from '@/features/timetable/validation'

export type ReviewSubject = {
  id: string
  name: string
  code: string
  faculty_name: string
}

/** One editable row of the verification table. */
export type ReviewRow = {
  id: string
  /** `''` until the user picks a day. */
  dayOfWeek: string
  startTime: string
  endTime: string
  /** A subject id, `'new'`, or `''` when nothing is chosen yet. */
  subjectChoice: string
  newSubjectName: string
  classroom: string
  confidence: number
  sourceLine: string
}

export const NEW_SUBJECT = 'new'

const clock = /^([01]\d|2[0-3]):([0-5]\d)$/

export function rowProblems(row: ReviewRow): string[] {
  const problems: string[] = []

  if (!/^[0-6]$/.test(row.dayOfWeek)) problems.push('Pick a day')
  if (!clock.test(row.startTime)) problems.push('Pick a start time')
  if (!clock.test(row.endTime)) problems.push('Pick an end time')

  if (clock.test(row.startTime) && clock.test(row.endTime)) {
    if (minutesOf(row.endTime) <= minutesOf(row.startTime)) {
      problems.push('End must be after start')
    }
  }

  if (row.subjectChoice === '') {
    problems.push('Choose a subject')
  } else if (
    row.subjectChoice === NEW_SUBJECT &&
    row.newSubjectName.trim().length === 0
  ) {
    problems.push('Name the new subject')
  }

  return problems
}

type Span = { day_of_week: number; start_time: string; end_time: string }

/** A clash inside the review table or with a slot that is already saved. */
export function overlapMessage(
  row: ReviewRow,
  rows: ReviewRow[],
  saved: Span[],
): string | null {
  if (!/^[0-6]$/.test(row.dayOfWeek)) return null
  if (!clock.test(row.startTime) || !clock.test(row.endTime)) return null
  if (minutesOf(row.endTime) <= minutesOf(row.startTime)) return null

  const day = Number(row.dayOfWeek)
  const start = minutesOf(row.startTime)
  const end = minutesOf(row.endTime)

  const clash = saved.find(
    (slot) =>
      slot.day_of_week === day &&
      start < minutesOf(slot.end_time) &&
      end > minutesOf(slot.start_time),
  )
  if (clash) return 'Overlaps a saved slot'

  const otherClash = rows.find(
    (other) =>
      other.id !== row.id &&
      /^[0-6]$/.test(other.dayOfWeek) &&
      Number(other.dayOfWeek) === day &&
      clock.test(other.startTime) &&
      clock.test(other.endTime) &&
      start < minutesOf(other.endTime) &&
      end > minutesOf(other.startTime),
  )

  return otherClash ? 'Overlaps another row' : null
}

export function reviewIsReady(rows: ReviewRow[], saved: Span[]): boolean {
  if (rows.length === 0) return false
  return rows.every(
    (row) => rowProblems(row).length === 0 && overlapMessage(row, rows, saved) === null,
  )
}

/** A row's trouble, in one short sentence, for the row's own message field. */
export function rowErrorText(
  row: ReviewRow,
  rows: ReviewRow[],
  saved: Span[],
): string | null {
  const problems = rowProblems(row)
  if (problems.length > 0) return problems[0] ?? 'Check this row'
  return overlapMessage(row, rows, saved)
}

export function problemCount(rows: ReviewRow[], saved: Span[]): number {
  return rows.filter((row) => rowErrorText(row, rows, saved) !== null).length
}
