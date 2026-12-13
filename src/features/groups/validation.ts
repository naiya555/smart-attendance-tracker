import { z } from 'zod'

export const classSchema = z.object({
  name: z.string().trim().min(2, 'Enter a group name').max(80, 'Use 80 characters or fewer'),
  collegeName: z.string().trim().max(120, 'Use 120 characters or fewer'),
  department: z.string().trim().max(120, 'Use 120 characters or fewer'),
  division: z.string().trim().max(40, 'Use 40 characters or fewer'),
  semesterLabel: z.string().trim().max(60, 'Use 60 characters or fewer'),
})

export type ClassFormValues = z.infer<typeof classSchema>

export const joinClassSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6,10}$/, 'Enter the 8-character code from your classmate'),
})

export type JoinClassValues = z.infer<typeof joinClassSchema>
