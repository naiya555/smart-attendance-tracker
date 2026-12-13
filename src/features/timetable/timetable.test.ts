import { describe, expect, it } from 'vitest'
import { friendlyError } from '@/lib/errors'
import {
  findOverlap,
  nextSequence,
  slotSchema,
  toClock,
} from '@/features/timetable/validation'
import {
  deriveSubjectCode,
  matchSubject,
  parseTimetableText,
} from '@/features/timetableUpload/parse'
import {
  parsePositionedText,
  parseTextPages,
  type PositionedText,
} from '@/features/timetableUpload/layout'
import {
  reviewIsReady,
  rowProblems,
  type ReviewRow,
} from '@/features/timetableUpload/review'

let counter = 0
const makeId = () => `row-${(counter += 1)}`

const text = [
  'CLASS TIMETABLE 2025-26',
  'MON 09:00-10:00 Data Structures Room 204',
  'Tue 11:00 - 12:00 Operating Systems Lab 3',
  'Wednesday',
  '14:00-15:30 DBMS',
  'Lunch break',
].join('\n')

describe('slot form', () => {
  const valid = {
    subjectId: '6f3c3f1e-8b6a-4d3a-9a58-1d0f5a5a1111',
    dayOfWeek: '1',
    startTime: '09:00',
    endTime: '10:00',
    classroom: '',
    lectureSequence: '1',
  }

  it('accepts a normal slot', () => {
    expect(slotSchema.safeParse(valid).success).toBe(true)
  })

  it('refuses an end time before the start time', () => {
    const parsed = slotSchema.safeParse({
      ...valid,
      startTime: '10:00',
      endTime: '09:00',
    })
    expect(parsed.success).toBe(false)
    const messages = parsed.success
      ? []
      : parsed.error.issues.map((issue) => issue.message)
    expect(messages).toContain('The end time must be after the start time')
  })

  it('normalises a stored time', () => {
    expect(toClock('09:05:00')).toBe('09:05')
    expect(toClock('09:05')).toBe('09:05')
  })
})

describe('overlap rule', () => {
  const saved = [
    { id: 'a', day_of_week: 1, start_time: '09:00:00', end_time: '10:00:00' },
    { id: 'b', day_of_week: 2, start_time: '09:00:00', end_time: '10:00:00' },
  ]

  it('finds a clash on the same day', () => {
    const clash = findOverlap(
      { day_of_week: 1, start_time: '09:30', end_time: '10:30' },
      saved,
    )
    expect(clash?.id).toBe('a')
  })

  it('allows the same time on another day', () => {
    expect(
      findOverlap({ day_of_week: 3, start_time: '09:00', end_time: '10:00' }, saved),
    ).toBeNull()
  })

  it('allows a slot that starts exactly when the other ends', () => {
    expect(
      findOverlap({ day_of_week: 1, start_time: '10:00', end_time: '11:00' }, saved),
    ).toBeNull()
  })

  it('ignores the slot being edited', () => {
    expect(
      findOverlap(
        { id: 'a', day_of_week: 1, start_time: '09:00', end_time: '10:00' },
        saved,
      ),
    ).toBeNull()
  })
})

describe('lecture sequence', () => {
  it('counts the lectures of the same subject on the same day', () => {
    const slots = [
      { day_of_week: 1, subject_id: 'math' },
      { day_of_week: 1, subject_id: 'math' },
      { day_of_week: 2, subject_id: 'math' },
    ]
    expect(nextSequence(slots, 1, 'math')).toBe(3)
    expect(nextSequence(slots, 3, 'math')).toBe(1)
  })
})

describe('timetable text', () => {
  it('reads one row per line with a time range', () => {
    const rows = parseTimetableText(text, makeId)
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.dayOfWeek)).toEqual([1, 2, 3])
    expect(rows.map((row) => `${row.startTime}-${row.endTime}`)).toEqual([
      '09:00-10:00',
      '11:00-12:00',
      '14:00-15:30',
    ])
    expect(rows[0]?.subjectText).toBe('Data Structures')
    expect(rows[0]?.classroom).toBe('204')
    expect(rows[1]?.classroom).toBe('3')
  })

  it('takes the day from a heading line for the rows below it', () => {
    const rows = parseTimetableText('Wednesday\n14:00-15:30 DBMS', makeId)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.dayOfWeek).toBe(3)
    expect(rows[0]?.subjectText).toBe('DBMS')
  })

  it('skips a heading or a break line', () => {
    const rows = parseTimetableText('CLASS TIMETABLE\nLunch 13:00-14:00', makeId)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.subjectText).toBe('Lunch')
  })

  it('accepts a 12-hour clock', () => {
    const rows = parseTimetableText('Mon 9:00 am - 10:30 am Maths', makeId)
    expect(rows[0]?.startTime).toBe('09:00')
    expect(rows[0]?.endTime).toBe('10:30')
  })

  it('reads several times that sit on one line as separate rows', () => {
    const rows = parseTimetableText('Mon 9:00-10:00 Maths 11:00-12:00 Physics', makeId)
    expect(rows.map((row) => `${row.startTime}-${row.endTime}`)).toEqual([
      '09:00-10:00',
      '11:00-12:00',
    ])
    expect(rows.map((row) => row.subjectText)).toEqual(['Maths', 'Physics'])
    expect(rows.every((row) => row.dayOfWeek === 1)).toBe(true)
  })
})

describe('grid timetable', () => {
  const at = (text: string, x: number, y: number, width = 40): PositionedText => ({
    text,
    x,
    y,
    width,
    height: 10,
  })

  // Days across the top, clock ranges down the left column, one subject per
  // cell. This is the common college layout that line-by-line reading misses.
  const grid = [
    at('Mon', 200, 50),
    at('Tue', 300, 50),
    at('Wed', 400, 50),
    at('Thu', 500, 50),
    at('Fri', 600, 50),
    at('9:00-10:00', 40, 100, 70),
    at('10:00-11:00', 40, 150, 80),
    at('Maths', 210, 100),
    at('Physics', 310, 100),
    at('Chemistry', 410, 150, 60),
    at('Lab', 510, 150),
  ]

  it('reads a day-column grid from word positions', () => {
    const rows = parsePositionedText(grid, 700, makeId)
    expect(
      rows.map(
        (row) => `${row.dayOfWeek} ${row.startTime}-${row.endTime} ${row.subjectText}`,
      ),
    ).toEqual([
      '1 09:00-10:00 Maths',
      '2 09:00-10:00 Physics',
      '3 10:00-11:00 Chemistry',
      '4 10:00-11:00 Lab',
    ])
  })

  it('keeps a grid out of the plain line parser', () => {
    const rows = parseTextPages(
      [
        {
          pageNumber: 1,
          text: [
            'Mon Tue Wed Thu Fri',
            '9:00-10:00 Maths Physics',
            '10:00-11:00 Chemistry Lab',
          ].join('\n'),
          items: grid,
          width: 700,
          height: 800,
        },
      ],
      makeId,
    )
    expect(rows).toHaveLength(4)
    expect(rows.every((row) => row.dayOfWeek !== null)).toBe(true)
  })

  // Times across the top, days down the left column.
  it('reads a transposed grid', () => {
    const items = [
      at('9:00-10:00', 200, 50, 70),
      at('11:00-12:00', 400, 50, 70),
      at('Mon', 30, 100, 30),
      at('Maths', 210, 100),
      at('Physics', 410, 100, 50),
      at('Tue', 30, 160, 30),
      at('DBMS', 210, 160),
    ]
    const rows = parsePositionedText(items, 700, makeId)
    expect(
      rows.map((row) => `${row.dayOfWeek} ${row.startTime} ${row.subjectText}`),
    ).toEqual(['1 09:00 Maths', '1 11:00 Physics', '2 09:00 DBMS'])
  })
})

describe('subject matching', () => {
  const subjects = [
    { id: 's1', name: 'Data Structures', code: 'DS' },
    { id: 's2', name: 'Operating Systems', code: 'OS' },
  ]

  it('matches a code whatever the case', () => {
    expect(matchSubject('ds', subjects).subject?.id).toBe('s1')
  })

  it('matches a full name', () => {
    expect(matchSubject('Operating Systems', subjects)).toEqual({
      subject: subjects[1],
      exact: true,
    })
  })

  it('leaves an unknown name unmatched', () => {
    expect(matchSubject('Discrete Maths', subjects).subject).toBeNull()
  })

  it('derives a free code for a new subject', () => {
    expect(deriveSubjectCode('Discrete Maths', [])).toBe('DM')
    expect(deriveSubjectCode('Data Structures', ['DS'])).toBe('DS2')
  })
})

describe('review table', () => {
  const row: ReviewRow = {
    id: 'r1',
    dayOfWeek: '1',
    startTime: '09:00',
    endTime: '10:00',
    subjectChoice: 's1',
    newSubjectName: '',
    classroom: '',
    confidence: 1,
    sourceLine: '',
  }

  it('accepts a complete row', () => {
    expect(rowProblems(row)).toEqual([])
    expect(reviewIsReady([row], [])).toBe(true)
  })

  it('needs a day and a subject', () => {
    const problems = rowProblems({ ...row, dayOfWeek: '', subjectChoice: '' })
    expect(problems).toContain('Pick a day')
    expect(problems).toContain('Choose a subject')
  })

  it('stops two rows from overlapping', () => {
    const second: ReviewRow = { ...row, id: 'r2', startTime: '09:30', endTime: '10:30' }
    expect(reviewIsReady([row, second], [])).toBe(false)
  })

  it('stops a row overlapping a saved slot', () => {
    expect(
      reviewIsReady(
        [row],
        [{ day_of_week: 1, start_time: '09:30:00', end_time: '10:30:00' }],
      ),
    ).toBe(false)
  })

  it('explains the overlap in the error text', () => {
    expect(
      friendlyError({
        message:
          'conflicting key value violates exclusion constraint "ex_timetables_no_overlap"',
      }),
    ).toBe('That time overlaps another timetable slot. Change the start or end time.')
  })
})
