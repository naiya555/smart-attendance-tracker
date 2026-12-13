import { describe, expect, it } from 'vitest'
import { friendlyError } from '@/lib/errors'
import {
  isDuplicateCode,
  subjectSchema,
  toSubjectInput,
} from '@/features/subjects/validation'

const valid = {
  name: 'Data Structures',
  code: 'ds',
  facultyName: 'Prof. Rao',
  colorHex: '#2563EB',
  targetPct: '80',
}

describe('subject form', () => {
  it('accepts a full subject', () => {
    expect(subjectSchema.safeParse(valid).success).toBe(true)
  })

  it('needs a name and a code', () => {
    const parsed = subjectSchema.safeParse({ ...valid, name: ' ', code: '' })
    expect(parsed.success).toBe(false)
    const messages = parsed.success
      ? []
      : parsed.error.issues.map((issue) => issue.message)
    expect(messages).toContain('Enter a subject name')
    expect(messages).toContain('Enter the subject code')
  })

  it('rejects a target above 100 and an empty colour', () => {
    const parsed = subjectSchema.safeParse({
      ...valid,
      targetPct: '120',
      colorHex: 'blue',
    })
    expect(parsed.success).toBe(false)
  })

  it('turns an empty target into null and upper-cases the code', () => {
    const parsed = subjectSchema.parse({ ...valid, targetPct: '' })
    expect(toSubjectInput(parsed)).toEqual({
      name: 'Data Structures',
      code: 'DS',
      faculty_name: 'Prof. Rao',
      color_hex: '#2563EB',
      custom_target_pct: null,
    })
  })

  it('finds a duplicate code whatever the case', () => {
    expect(isDuplicateCode('ds', [{ code: 'DS' }])).toBe(true)
    expect(isDuplicateCode('OS', [{ code: 'DS' }])).toBe(false)
  })
})

describe('the duplicate code message', () => {
  it('is shown for the unique constraint error', () => {
    expect(
      friendlyError({
        message:
          'duplicate key value violates unique constraint "uq_user_sem_subject_code"',
      }),
    ).toBe('A subject with this code already exists in this semester.')
  })
})
