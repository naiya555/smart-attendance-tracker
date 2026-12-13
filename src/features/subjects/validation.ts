import { z } from 'zod'

const hexColour = /^#[0-9A-Fa-f]{6}$/

/**
 * The target override stays a string so an empty field means "use the profile
 * target". Codes are saved upper case: the duplicate check and the class
 * timetable matching are easier to reason about that way.
 */
export const subjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a subject name')
    .max(80, 'Use 80 characters or fewer'),
  code: z
    .string()
    .trim()
    .min(1, 'Enter the subject code')
    .max(20, 'Use 20 characters or fewer'),
  facultyName: z.string().trim().max(80, 'Use 80 characters or fewer'),
  colorHex: z.string().trim().regex(hexColour, 'Choose a colour'),
  targetPct: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (Number(value) > 0 && Number(value) <= 100),
      'Use a number above 0 and up to 100, or leave it empty',
    ),
})

export type SubjectFormValues = z.infer<typeof subjectSchema>

export function toSubjectInput(values: SubjectFormValues) {
  return {
    name: values.name,
    code: values.code.toUpperCase(),
    faculty_name: values.facultyName,
    color_hex: values.colorHex.toUpperCase(),
    custom_target_pct: values.targetPct === '' ? null : Number(values.targetPct),
  }
}

/** Fails when the same code is typed twice, before the server says so. */
export function isDuplicateCode(code: string, existing: { code: string }[]): boolean {
  return existing.some((subject) => subject.code.toUpperCase() === code.toUpperCase())
}
