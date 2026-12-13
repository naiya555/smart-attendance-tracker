import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { useToast } from '@/components/ui/toast-context'
import { friendlyError } from '@/lib/errors'
import { missingSupabaseEnv, supabaseEnv } from '@/lib/supabase'
import { useAuth } from '@/features/auth/auth-context'
import {
  newPasswordSchema,
  resetSchema,
  signInSchema,
  signUpSchema,
  type NewPasswordValues,
  type ResetValues,
  type SignInValues,
  type SignUpValues,
} from '@/features/auth/validation'

export type AuthMode = 'signin' | 'signup' | 'reset' | 'new-password'

type ModeProps = { onMode: (mode: AuthMode) => void }

function useSubmitError() {
  const [error, setError] = useState<string | null>(null)
  return { error, setError }
}

function SignInForm({ onMode }: ModeProps) {
  const { signIn } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { error, setError } = useSubmitError()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({ resolver: zodResolver(signInSchema) })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await signIn(values.email, values.password)
      navigate('/', { replace: true })
    } catch (cause) {
      const message = friendlyError(cause)
      setError(message)
      toast({ tone: 'error', title: 'Could not sign in', description: message })
    }
  })

  return (
    <Card className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Sign in</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Your attendance data is private to your account.
        </p>
      </div>

      <form className="space-y-3" onSubmit={onSubmit} noValidate>
        <Input
          id="email"
          label="College email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <Input
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          className="text-brand-700 hover:underline"
          onClick={() => onMode('signup')}
        >
          Create an account
        </button>
        <button
          type="button"
          className="text-ink-muted hover:underline"
          onClick={() => onMode('reset')}
        >
          Forgot password?
        </button>
      </div>
    </Card>
  )
}

function SignUpForm({ onMode }: ModeProps) {
  const { signUp } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { error, setError } = useSubmitError()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({ resolver: zodResolver(signUpSchema) })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      const { needsEmailConfirmation } = await signUp({
        email: values.email,
        password: values.password,
        fullName: values.fullName,
      })

      if (needsEmailConfirmation) {
        toast({
          tone: 'success',
          title: 'Check your inbox',
          description: 'Open the link in the email to confirm your account.',
        })
        onMode('signin')
        return
      }

      navigate('/', { replace: true })
    } catch (cause) {
      const message = friendlyError(cause)
      setError(message)
      toast({ tone: 'error', title: 'Could not create the account', description: message })
    }
  })

  return (
    <Card className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Create an account</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Use the email you want for attendance records.
        </p>
      </div>

      <form className="space-y-3" onSubmit={onSubmit} noValidate>
        <Input
          id="fullName"
          label="Full name"
          autoComplete="name"
          error={errors.fullName?.message}
          {...register('fullName')}
        />
        <Input
          id="email"
          label="College email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <Input
          id="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.password?.message}
          {...register('password')}
        />
        <Input
          id="confirmPassword"
          label="Repeat password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Creating…' : 'Create account'}
        </Button>
      </form>

      <p className="text-sm">
        <button
          type="button"
          className="text-brand-700 hover:underline"
          onClick={() => onMode('signin')}
        >
          I already have an account
        </button>
      </p>
    </Card>
  )
}

function ResetForm({ onMode }: ModeProps) {
  const { requestPasswordReset } = useAuth()
  const { toast } = useToast()
  const { error, setError } = useSubmitError()
  const [sentTo, setSentTo] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({ resolver: zodResolver(resetSchema) })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await requestPasswordReset(values.email)
      setSentTo(values.email)
      toast({ tone: 'success', title: 'Reset email sent', description: values.email })
    } catch (cause) {
      const message = friendlyError(cause)
      setError(message)
      toast({ tone: 'error', title: 'Could not send the email', description: message })
    }
  })

  return (
    <Card className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Reset password</h1>
        <p className="mt-1 text-sm text-ink-muted">
          We send a link to your email. Open it to set a new password.
        </p>
      </div>

      {sentTo ? (
        <p className="rounded-lg border border-line bg-surface-muted p-3 text-sm">
          A reset link is on its way to {sentTo}.
        </p>
      ) : (
        <form className="space-y-3" onSubmit={onSubmit} noValidate>
          <Input
            id="email"
            label="College email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      )}

      <p className="text-sm">
        <button
          type="button"
          className="text-brand-700 hover:underline"
          onClick={() => onMode('signin')}
        >
          Back to sign in
        </button>
      </p>
    </Card>
  )
}

function NewPasswordForm() {
  const { updatePassword } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { error, setError } = useSubmitError()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordValues>({ resolver: zodResolver(newPasswordSchema) })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await updatePassword(values.password)
      toast({ tone: 'success', title: 'Password changed' })
      navigate('/', { replace: true })
    } catch (cause) {
      const message = friendlyError(cause)
      setError(message)
      toast({ tone: 'error', title: 'Could not change the password', description: message })
    }
  })

  return (
    <Card className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Set a new password</h1>
        <p className="mt-1 text-sm text-ink-muted">Choose a password you have not used here.</p>
      </div>

      <form className="space-y-3" onSubmit={onSubmit} noValidate>
        <Input
          id="password"
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.password?.message}
          {...register('password')}
        />
        <Input
          id="confirmPassword"
          label="Repeat password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save password'}
        </Button>
      </form>
    </Card>
  )
}

function initialModeFrom(prop: AuthMode | undefined): AuthMode {
  if (prop) return prop
  if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
    return 'new-password'
  }
  return 'signin'
}

export function AuthPage({ initialMode }: { initialMode?: AuthMode } = {}) {
  const { status } = useAuth()
  const [mode, setMode] = useState<AuthMode>(() => initialModeFrom(initialMode))
  const notReady = !supabaseEnv.isConfigured

  // A recovery link signs the user in, so only that mode stays on this screen.
  if (status === 'signed_in' && mode !== 'new-password') {
    return <Navigate to="/" replace />
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 flex items-center gap-2">
        <span className="inline-flex size-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          SA
        </span>
        <span className="font-semibold">Smart Attendance</span>
      </div>

      <SetupNotice missing={missingSupabaseEnv} />

      {notReady ? (
        <Card className="space-y-4">
          <div>
            <h1 className="text-lg font-semibold">Sign in</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Your attendance data is private to your account.
            </p>
          </div>
          <p className="rounded-lg border border-line bg-surface-muted p-3 text-sm text-ink-muted">
            Sign-in turns on when the Supabase keys are added to the environment.
          </p>
        </Card>
      ) : mode === 'signin' ? (
        <SignInForm onMode={setMode} />
      ) : mode === 'signup' ? (
        <SignUpForm onMode={setMode} />
      ) : mode === 'reset' ? (
        <ResetForm onMode={setMode} />
      ) : (
        <NewPasswordForm />
      )}
    </div>
  )
}
