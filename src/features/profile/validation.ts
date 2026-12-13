import { z } from 'zod'

/**
 * The target stays a string in the form so an empty field can show a clear
 * message; it becomes a number only on save.
 */
export const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter your full name')
    .max(120, 'Use 120 characters or fewer'),
  rollNumber: z.string().trim().max(40, 'Use 40 characters or fewer'),
  collegeName: z.string().trim().max(120, 'Use 120 characters or fewer'),
  department: z.string().trim().max(120, 'Use 120 characters or fewer'),
  division: z.string().trim().max(40, 'Use 40 characters or fewer'),
  targetPercentage: z
    .string()
    .trim()
    .min(1, 'Enter a target percentage')
    .refine((value) => {
      const number = Number(value)
      return Number.isFinite(number) && number > 0 && number <= 100
    }, 'Use a number above 0 and up to 100'),
})

export type ProfileFormValues = z.infer<typeof profileSchema>
