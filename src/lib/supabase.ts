import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export const supabaseEnv = {
  url,
  anonKey,
  isConfigured: url.length > 0 && anonKey.length > 0,
} as const

/** Names of the missing variables, for an honest setup notice in the UI. */
export const missingSupabaseEnv: string[] = [
  ...(url.length === 0 ? ['VITE_SUPABASE_URL'] : []),
  ...(anonKey.length === 0 ? ['VITE_SUPABASE_ANON_KEY'] : []),
]

let client: SupabaseClient | null = null

/**
 * Returns the shared Supabase client. Throws a clear error when the env
 * is missing instead of silently calling a bogus URL.
 */
export function getSupabase(): SupabaseClient {
  if (!supabaseEnv.isConfigured) {
    throw new Error(
      `Supabase is not configured. Add ${missingSupabaseEnv.join(' and ')} to .env (see .env.example).`,
    )
  }

  client ??= createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })

  return client
}
