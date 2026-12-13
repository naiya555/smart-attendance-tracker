import { getSupabase } from '@/lib/supabase'
import type { Profile } from '@/features/profile/types'

/** Row shape sent back to `public.profiles` (all columns the owner may change). */
export type ProfileUpdate = {
  full_name: string
  roll_number: string | null
  college_name: string
  department: string
  division: string
  target_percentage: number
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await getSupabase()
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()

  if (error) throw error
  return (data as Profile | null) ?? null
}

export async function saveProfile(userId: string, input: ProfileUpdate): Promise<Profile> {
  const { data, error } = await getSupabase()
    .from('profiles')
    .update(input)
    .eq('id', userId)
    .select('*')
    .single()

  if (error) throw error
  return data as Profile
}
