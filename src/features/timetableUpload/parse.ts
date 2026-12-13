/**
 * Turns the text of a timetable into draft rows. It is deliberately tolerant:
 * every draft stays editable, so a wrong guess costs one correction, not a
 * re-upload. Nothing here writes to the database.
 */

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

const DAY_PREFIX = /^([A-Za-z]{3,9})\.?,?\s*/

const TIME_RANGE =
  /(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:-|–|—|to|till)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i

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

/**
 * One line of text becomes at most one draft row. A line without a time
 * range is not a slot, so it is skipped; a line that is only a day name sets
 * the day for the rows below it, which is how table-style PDFs read.
 */
export function parseTimetableText(text: string, makeId: () => string): DraftRow[] {
  const rows: DraftRow[] = []
  let currentDay: number | null = null

  for (const rawLine of text.split(/\r?\n/)) {
    const line = clean(rawLine)
    if (line.length === 0) continue

    let rest = line
    const dayMatch = rest.match(DAY_PREFIX)
    let day = currentDay
    if (dayMatch) {
      const word = (dayMatch[1] ?? '').toLowerCase()
      const found = DAY_WORDS[word]
      if (found !== undefined) {
        day = found
        rest = clean(rest.slice(dayMatch[0].length))
        if (rest.length === 0) {
          currentDay = found
          continue
        }
      }
    }

    const timeMatch = rest.match(TIME_RANGE)
    if (!timeMatch) continue

    const startTime = parseClock(
      timeMatch[1] ?? '',
      timeMatch[2],
      timeMatch[3] ?? undefined,
    )
    const endTime = parseClock(
      timeMatch[4] ?? '',
      timeMatch[5],
      timeMatch[6] ?? undefined,
    )
    if (!startTime || !endTime) continue

    let subjectText = clean(rest.replace(timeMatch[0], ' '))
    const roomMatch = subjectText.match(ROOM)
    let classroom = ''
    if (roomMatch) {
      classroom = (roomMatch[1] ?? '').toUpperCase()
      subjectText = clean(subjectText.replace(roomMatch[0], ' '))
    }

    // A short remainder is a plausible subject; a long one is a sentence
    // (headers, footnotes), so only the code-like words are kept.
    if (subjectText.length > 60) {
      subjectText =
        subjectText
          .split(/\s{2,}/)[0]
          ?.slice(0, 60)
          .trim() ?? ''
    }

    let confidence = 0.4 // a complete time range is the strong signal
    if (day !== null) confidence += 0.3
    if (subjectText.length > 0) confidence += 0.3

    rows.push({
      id: makeId(),
      dayOfWeek: day,
      startTime,
      endTime,
      subjectText,
      classroom,
      confidence: Math.min(1, Number(confidence.toFixed(2))),
      sourceLine: line.slice(0, 200),
    })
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
