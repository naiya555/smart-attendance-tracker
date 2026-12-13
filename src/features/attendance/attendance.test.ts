import { describe, expect, it } from 'vitest'
import {
  STATUS_OPTIONS,
  extraLectureProblem,
  isValidIsoDate,
  isPending,
  shiftIsoDate,
  statusMeta,
  summarize,
} from '@/features/attendance/validation'
import type { AttendanceStatus, DayLecture } from '@/features/attendance/types'

function makeLecture(
  status: AttendanceStatus | null,
  overrides: Partial<DayLecture> = {},
): DayLecture {
  return {
    id: `lecture-${Math.random().toString(36).slice(2)}`,
    user_id: 'user-1',
    semester_id: 'semester-1',
    timetable_id: null,
    subject_id: 'subject-1',
    lecture_date: '2026-12-13',
    start_time: '09:00:00',
    end_time: '10:00:00',
    classroom: null,
    is_extra: false,
    is_cancelled_override: false,
    conducted_during_event: false,
    notes: null,
    created_at: '2026-12-13T00:00:00Z',
    updated_at: '2026-12-13T00:00:00Z',
    subject_name: 'Data Structures',
    subject_code: 'DS',
    color_hex: '#2563EB',
    attendance:
      status === null
        ? null
        : {
            id: 'mark-1',
            user_id: 'user-1',
            lecture_id: 'lecture-1',
            status,
            remarks: null,
            source: 'web',
            marked_at: '2026-12-13T00:00:00Z',
            updated_at: '2026-12-13T00:00:00Z',
          },
    ...overrides,
  }
}

describe('attendance statuses', () => {
  it('offers all seven statuses', () => {
    expect(STATUS_OPTIONS.map((option) => option.value)).toEqual([
      'present',
      'absent',
      'cancelled',
      'holiday',
      'college_event',
      'no_lecture_scheduled',
      'extra_lecture',
    ])
  })

  it('counts only present and extra lectures as attended', () => {
    const attended = STATUS_OPTIONS.filter((option) => option.attended).map(
      (option) => option.value,
    )
    expect(attended).toEqual(['present', 'extra_lecture'])
  })

  it('reads back the label of a status', () => {
    expect(statusMeta('college_event').label).toBe('College event')
    expect(statusMeta('no_lecture_scheduled').conducted).toBe(false)
  })
})

describe('day summary', () => {
  it('leaves an unmarked lecture pending and counts it as conducted', () => {
    const summary = summarize([
      makeLecture('present'),
      makeLecture('absent'),
      makeLecture(null),
      makeLecture('cancelled'),
    ])

    expect(summary.total).toBe(4)
    expect(summary.pending).toBe(1)
    expect(summary.attended).toBe(1)
    expect(summary.conducted).toBe(3)
    expect(summary.excused).toBe(1)
    expect(summary.percentage).toBeCloseTo(33.33, 1)
  })

  it('shows no percentage when nothing was conducted', () => {
    const summary = summarize([makeLecture('holiday'), makeLecture('cancelled')])
    expect(summary.percentage).toBeNull()
  })

  it('treats a lecture with no mark as pending', () => {
    expect(isPending(makeLecture(null))).toBe(true)
    expect(isPending(makeLecture('present'))).toBe(false)
  })
})

describe('dates', () => {
  it('moves across a month and a year', () => {
    expect(shiftIsoDate('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftIsoDate('2028-03-01', -1)).toBe('2028-02-29')
  })

  it('rejects a date that does not exist', () => {
    expect(isValidIsoDate('2026-02-30')).toBe(false)
    expect(isValidIsoDate('2026-12-13')).toBe(true)
    expect(isValidIsoDate('13-12-2026')).toBe(false)
  })
})

describe('extra lecture form', () => {
  it('needs a subject and a forward time range', () => {
    expect(
      extraLectureProblem({ subjectId: '', startTime: '09:00', endTime: '10:00' }),
    ).toBe('Choose a subject')
    expect(
      extraLectureProblem({
        subjectId: 'subject-1',
        startTime: '10:00',
        endTime: '09:00',
      }),
    ).toBe('The end time must be after the start time')
    expect(
      extraLectureProblem({
        subjectId: 'subject-1',
        startTime: '09:00',
        endTime: '10:00',
      }),
    ).toBeNull()
  })
})
