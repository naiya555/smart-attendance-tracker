import { z } from 'zod'

/** 0 = Sunday … 6 = Saturday, the same order as `extract(dow)` in Postgres. */
export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/** Monday first, the way a college week is read. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

const clock = /^([01]\d|2[0-3]):([0-5]\d)$/

/** Minutes since midnight. Accepts `HH:mm` and the `HH:mm:ss` Postgres returns. */
export function minutesOf(time: string): number {
  const [hours = '0', minutes = '0'] = time.split(':')
  return Number(hours) * 60 + Number(minutes)
}

/** `HH:mm:ss` becomes `HH:mm`, so an input and a stored row compare equal. */
export function toClock(time: string): string {
  const [hours = '00', minutes = '00'] = time.split(':')
  return `${hours.padStart(2, '0')}:${minutes.slice(0, 2).padStart(2, '0')}`
}

export function formatRange(start: string, end: string): string {
  return `${toClock(start)} – ${toClock(end)}`
}

export const slotSchema = z
  .object({
    subjectId: z.string().min(1, 'Choose a subject'),
    dayOfWeek: z
      .string()
      .refine((value) => /^[0-6]$/.test(value), 'Choose a day of the week'),
    startTime: z.string().regex(clock, 'Choose a start time'),
    endTime: z.string().regex(clock, 'Choose an end time'),
    classroom: z.string().trim().max(40, 'Use 40 characters or fewer'),
    lectureSequence: z
      .string()
      .refine(
        (value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 20,
        'Use a whole number from 1 to 20',
      ),
  })
  .refine((value) => minutesOf(value.endTime) > minutesOf(value.startTime), {
    message: 'The end time must be after the start time',
    path: ['endTime'],
  })

export type SlotFormValues = z.infer<typeof slotSchema>

type Span = {
  id?: string | undefined
  day_of_week: number
  start_time: string
  end_time: string
  is_active?: boolean
}

/**
 * Two slots clash when they share a day and their minutes overlap. The
 * database enforces the same rule with a GiST exclusion constraint; checking
 * here gives the user a clear message before the request.
 */
export function findOverlap<T extends Span>(candidate: Span, others: T[]): T | null {
  const start = minutesOf(candidate.start_time)
  const end = minutesOf(candidate.end_time)

  for (const other of others) {
    if (other.id !== undefined && other.id === candidate.id) continue
    if (other.is_active === false) continue
    if (other.day_of_week !== candidate.day_of_week) continue
    if (start < minutesOf(other.end_time) && end > minutesOf(other.start_time)) {
      return other
    }
  }

  return null
}

/** The n-th slot of the same subject on the same day, used for the sequence number. */
export function nextSequence(
  slots: { day_of_week: number; subject_id: string | null }[],
  dayOfWeek: number,
  subjectId: string,
): number {
  const count = slots.filter(
    (slot) => slot.day_of_week === dayOfWeek && slot.subject_id === subjectId,
  ).length
  return Math.min(20, count + 1)
}

/** Slots grouped per day, each day sorted by start time. */
export function groupByDay<T extends { day_of_week: number; start_time: string }>(
  slots: T[],
): { day: number; label: string; slots: T[] }[] {
  return WEEK_ORDER.map((day) => ({
    day,
    label: DAY_NAMES[day] ?? '',
    slots: slots
      .filter((slot) => slot.day_of_week === day)
      .sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time)),
  })).filter((group) => group.slots.length > 0)
}
