import { getSupabase } from '@/lib/supabase'
import type { ClassGroup, ClassMemberRow, ClassRole } from '@/features/groups/types'

export type ClassInput = {
  name: string
  college_name: string
  department: string
  division: string
  semester_label: string
}

export async function fetchClasses(): Promise<ClassGroup[]> {
  const { data, error } = await getSupabase()
    .from('classes')
    .select('*')
    .order('created_at', { ascending: true })

  if (error) throw error
  return (data ?? []) as ClassGroup[]
}

export async function fetchClass(classId: string): Promise<ClassGroup> {
  const { data, error } = await getSupabase()
    .from('classes')
    .select('*')
    .eq('id', classId)
    .single()

  if (error) throw error
  return data as ClassGroup
}

/** Creates the group and makes the caller its owner, in one server call. */
export async function createClass(input: ClassInput): Promise<ClassGroup> {
  const { data, error } = await getSupabase().rpc('create_class', {
    p_name: input.name,
    p_college: input.college_name,
    p_department: input.department,
    p_division: input.division,
    p_semester_label: input.semester_label,
  })

  if (error) throw error
  return data as ClassGroup
}

/** Always joins as `member`; the server sets the role. */
export async function joinClassByCode(code: string): Promise<ClassGroup> {
  const { data, error } = await getSupabase().rpc('join_class_by_code', {
    p_code: code,
  })

  if (error) throw error
  return data as ClassGroup
}

export async function fetchMemberDirectory(classId: string): Promise<ClassMemberRow[]> {
  const { data, error } = await getSupabase().rpc('class_member_directory', {
    p_class_id: classId,
  })

  if (error) throw error
  return (data ?? []) as ClassMemberRow[]
}

export async function rotateInviteCode(classId: string): Promise<string> {
  const { data, error } = await getSupabase().rpc('rotate_invite_code', {
    p_class_id: classId,
  })

  if (error) throw error
  return data as string
}

export async function setMemberRole(
  classId: string,
  userId: string,
  role: ClassRole,
): Promise<void> {
  const { error } = await getSupabase().rpc('set_class_member_role', {
    p_class_id: classId,
    p_user_id: userId,
    p_role: role,
  })

  if (error) throw error
}

export async function removeMember(classId: string, userId: string): Promise<void> {
  const { error } = await getSupabase().rpc('remove_class_member', {
    p_class_id: classId,
    p_user_id: userId,
  })

  if (error) throw error
}

export async function leaveClass(classId: string): Promise<void> {
  const { error } = await getSupabase().rpc('leave_class', { p_class_id: classId })

  if (error) throw error
}
