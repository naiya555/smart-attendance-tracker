import { z } from 'zod'

export const semesterSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Enter a semester name')
      .max(60, 'Use 60 characters or fewer'),
    academicYear: z
      .string()
      .trim()
      .min(4, 'Enter the academic year, for example 2026-27')
      .max(20, 'Use 20 characters or fewer'),
    startDate: z.string().min(1, 'Choose a start date'),
    endDate: z.string().min(1, 'Choose an end date'),
  })
  .refine((values) => values.endDate >= values.startDate, {
    message: 'The end date is before the start date',
    path: ['endDate'],
  })

export type SemesterFormValues = z.infer<typeof semesterSchema>
