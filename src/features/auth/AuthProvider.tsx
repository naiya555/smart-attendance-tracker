import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getSupabase, supabaseEnv } from '@/lib/supabase'
import type { Profile } from '@/features/profile/types'
import {
  AuthContext,
  type AuthContextValue,
  type AuthUser,
  type SignUpInput,
} from '@/features/auth/auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  // Without keys there is nothing to restore; the auth screen explains why.
  const [status, setStatus] = useState<AuthContextValue['status']>(() =>
    supabaseEnv.isConfigured ? 'loading' : 'signed_out',
  )
  const [user, setUser] = useState<AuthUser | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)

  const loadProfile = useCallback(async (id: string) => {
    const { data, error } = await getSupabase()
      .from('profiles')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (error) throw error
    setProfile((data as Profile | null) ?? null)
  }, [])

  useEffect(() => {
    if (!supabaseEnv.isConfigured) return

    const supabase = getSupabase()
    let active = true

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      const sessionUser = data.session?.user ?? null

      if (!sessionUser) {
        setUser(null)
        setProfile(null)
        setStatus('signed_out')
        return
      }

      setUser({ id: sessionUser.id, email: sessionUser.email ?? null })
      setStatus('signed_in')
      try {
        await loadProfile(sessionUser.id)
      } catch (error) {
        console.error('Could not load the profile', error)
      }
    })

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null
      setUser(nextUser ? { id: nextUser.id, email: nextUser.email ?? null } : null)
      setStatus(nextUser ? 'signed_in' : 'signed_out')

      if (nextUser) {
        // Runs outside the auth callback's transaction on purpose.
        void loadProfile(nextUser.id).catch((error: unknown) => {
          console.error('Could not load the profile', error)
        })
      } else {
        setProfile(null)
      }
    })

    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [loadProfile])

  const signUp = useCallback(async ({ email, password, fullName }: SignUpInput) => {
    const { data, error } = await getSupabase().auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName.trim() } },
    })

    if (error) throw error

    // No session means the project requires email confirmation.
    return { needsEmailConfirmation: data.session === null }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await getSupabase().auth.signInWithPassword({ email, password })
    if (error) throw error
  }, [])

  const signOut = useCallback(async () => {
    const { error } = await getSupabase().auth.signOut()
    if (error) throw error
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset`,
    })
    if (error) throw error
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await getSupabase().auth.updateUser({ password })
    if (error) throw error
  }, [])

  const refreshProfile = useCallback(async () => {
    if (user) await loadProfile(user.id)
  }, [loadProfile, user])

  const value: AuthContextValue = useMemo(
    () => ({
      status,
      user,
      profile,
      signUp,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      refreshProfile,
    }),
    [
      status,
      user,
      profile,
      signUp,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      refreshProfile,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
