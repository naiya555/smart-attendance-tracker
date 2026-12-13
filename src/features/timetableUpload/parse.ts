/**
 * Turns the text of a timetable into draft rows. It is deliberately tolerant:
 * every draft stays editable, so a wrong guess costs one correction, not a
 * re-upload. Nothing here writes to the database.
 */

import { minutesOf } from '@/features/timetable/validation'

export type DraftRow = {
  id: string
  dayOfWeek: number | null
  startTime: string
  endTime: string
  subjectText: string
  classroom: string
  confidence: number
  sourceLine: string
}

const DAY_WORDS: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
}

/** One word becomes a day number, or null when it is not a day name. */
export function parseDayWord(word: string): number | null {
  const key = word.toLowerCase().replace(/[^a-z]/g, '')
  if (key.length === 0) return null
  return DAY_WORDS[key] ?? null
}

const DAY_PREFIX = /^([A-Za-z]{3,9})\.?,?\s*/

// A single clock range: `9-10`, `09:00-10:00`, `10:30 AM - 11:30 AM`.
const TIME_RANGE_SOURCE =
  '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?\\s*(?:-|–|—|to|till)\\s*(\\d{1,2})(?:[:.](\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?'

const ROOM =
  /(?:room|class\s*room|hall|lab(?:oratory)?|seminar(?:\s*hall)?)\s*(?:no\.?|number|:|-)?\s*([A-Za-z0-9][A-Za-z0-9/-]{0,9})/i

const SEPARATORS = /^[\s|,;:./-]+|[\s|,;:./-]+$/g

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Reads one clock value; returns null when the number cannot be a time. */
export function parseClock(hourText: string, minuteText?: string, meridiem?: string) {
  let hours = Number(hourText)
  const minutes = Number(minuteText ?? '0')

  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || minutes > 59) return null
  if (meridiem) {
    if (hours < 1 || hours > 12) return null
    const lower = meridiem.toLowerCase().replace(/\./g, '')
    hours = (hours % 12) + (lower === 'pm' ? 12 : 0)
  } else if (hours > 23) {
    return null
  }

  return `${pad(hours)}:${pad(minutes)}`
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').replace(SEPARATORS, '').trim()
}

export type TimedRange = {
  startTime: string
  endTime: string
  /** Where the range starts in the text it was found in. */
  index: number
  length: number
}

/**
 * Every readable clock range in a piece of text, left to right. Ranges that
 * would run backwards are dropped, because they are dates or numbers, not a
 * lecture.
 */
export function timeRangesIn(text: string): TimedRange[] {
  const ranges: TimedRange[] = []
  const regex = new RegExp(TIME_RANGE_SOURCE, 'gi')
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    const startTime = parseClock(match[1] ?? '', match[2], match[3] ?? undefined)
    const endTime = parseClock(match[4] ?? '', match[5], match[6] ?? undefined)

    if (
      startTime !== null &&
      endTime !== null &&
      minutesOf(endTime) > minutesOf(startTime)
    ) {
      ranges.push({
        startTime,
        endTime,
        index: match.index,
        length: match[0].length,
      })
    }

    if (match.index === regex.lastIndex) regex.lastIndex += 1
  }

  return ranges
}

/** Splits a room number off a subject name. */
export function splitRoom(text: string): { subjectText: string; classroom: string } {
  const roomMatch = text.match(ROOM)
  if (!roomMatch) return { subjectText: text, classroom: '' }

  return {
    subjectText: clean(text.replace(roomMatch[0], ' ')),
    classroom: (roomMatch[1] ?? '').toUpperCase(),
  }
}

function subjectOf(text: string): string {
  // A short remainder is a plausible subject; a long one is a sentence
  // (headers, footnotes), so only the first part is kept.
  if (text.length <= 60) return text
  return (
    text
      .split(/\s{2,}/)[0]
      ?.slice(0, 60)
      .trim() ?? ''
  )
}

function countDayWords(text: string): number {
  const days = new Set<number>()
  for (const word of text.split(/\s+/)) {
    const day = parseDayWord(word)
    if (day !== null) days.add(day)
  }
  return days.size
}

/**
 * One line of text becomes at most one draft row per clock range. A line
 * without a time range is not a slot, so it is skipped; a line that is only a
 * day name sets the day for the rows below it, which is how table-style PDFs
 * read. A grid header (three or more day names) is skipped, because it is not
 * a lecture.
 */
export function parseTimetableText(text: string, makeId: () => string): DraftRow[] {
  const rows: DraftRow[] = []
  let currentDay: number | null = null

  for (const rawLine of text.split(/\r?\n/)) {
    const line = clean(rawLine)
    if (line.length === 0) continue
    if (countDayWords(line) >= 3) continue

    let rest = line
    let day = currentDay
    const dayMatch = rest.match(DAY_PREFIX)
    if (dayMatch) {
      const found = parseDayWord(dayMatch[1] ?? '')
      if (found !== null) {
        day = found
        rest = clean(rest.slice(dayMatch[0].length))
        if (rest.length === 0) {
          currentDay = found
          continue
        }
      }
    }

    const ranges = timeRangesIn(rest)
    if (ranges.length === 0) continue

    for (const [index, range] of ranges.entries()) {
      const next = ranges[index + 1]
      const after = clean(
        next
          ? rest.slice(range.index + range.length, next.index)
          : rest.slice(range.index + range.length),
      )
      const before = index === 0 ? clean(rest.slice(0, range.index)) : ''
      const split = splitRoom(after.length > 0 ? after : before)
      const subjectText = subjectOf(split.subjectText)

      let confidence = 0.4 // a complete time range is the strong signal
      if (day !== null) confidence += 0.3
      if (subjectText.length > 0) confidence += 0.3

      rows.push({
        id: makeId(),
        dayOfWeek: day,
        startTime: range.startTime,
        endTime: range.endTime,
        subjectText,
        classroom: split.classroom,
        confidence: Math.min(1, Number(confidence.toFixed(2))),
        sourceLine: line.slice(0, 200),
      })
    }
  }

  return rows
}

type Matchable = { id: string; name: string; code: string }

/**
 * Finds the subject a draft row names. An exact code or name wins; a name that
 * contains the other is accepted at lower confidence. No fuzzy scoring, so the
 * user can trust the match.
 */
export function matchSubject(
  text: string,
  subjects: Matchable[],
): { subject: Matchable | null; exact: boolean } {
  if (text.trim().length === 0) return { subject: null, exact: false }

  const needle = text.trim().toLowerCase()
  const byCode = subjects.find((subject) => subject.code.toLowerCase() === needle)
  if (byCode) return { subject: byCode, exact: true }

  const byName = subjects.find((subject) => subject.name.toLowerCase() === needle)
  if (byName) return { subject: byName, exact: true }

  const partial = subjects.find((subject) => {
    const name = subject.name.toLowerCase()
    return name.length >= 4 && (needle.includes(name) || name.includes(needle))
  })

  return { subject: partial ?? null, exact: false }
}

/** A readable code for a new subject: initials of its words, unique in the semester. */
export function deriveSubjectCode(name: string, existingCodes: string[]): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0)

  const initials = words.map((word) => word[0]).join('')
  const base = (initials.length >= 2 ? initials : name.slice(0, 4)).slice(0, 6) || 'SUBJ'
  const taken = new Set(existingCodes.map((code) => code.toUpperCase()))

  let candidate = base
  let suffix = 2
  while (taken.has(candidate)) {
    candidate = `${base.slice(0, 4)}${suffix}`
    suffix += 1
  }

  return candidate
}
