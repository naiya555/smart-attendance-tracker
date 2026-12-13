import { createContext, useContext } from 'react'
import type { Profile } from '@/features/profile/types'

export type AuthUser = {
  id: string
  email: string | null
}

export type SignUpInput = {
  email: string
  password: string
  fullName: string
}

export type AuthContextValue = {
  status: 'loading' | 'signed_out' | 'signed_in'
  user: AuthUser | null
  profile: Profile | null
  /** True after a successful signup that still needs an email confirmation. */
  signUp: (input: SignUpInput) => Promise<{ needsEmailConfirmation: boolean }>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  refreshProfile: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>')
  }
  return context
}
