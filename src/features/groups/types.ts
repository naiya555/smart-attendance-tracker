export type ClassRole = 'owner' | 'editor' | 'member'

/** Row shape of `public.classes`. */
export type ClassGroup = {
  id: string
  name: string
  college_name: string
  department: string
  division: string
  semester_label: string
  invite_code: string
  created_by: string
  created_at: string
  updated_at: string
}

/** Row of `class_member_directory()`: name and role only, no private data. */
export type ClassMemberRow = {
  user_id: string
  full_name: string
  role: ClassRole
  joined_at: string
}
