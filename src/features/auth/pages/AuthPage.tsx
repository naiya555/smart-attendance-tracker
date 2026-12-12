import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { missingSupabaseEnv } from '@/lib/supabase'

export function AuthPage() {
  const notReady = missingSupabaseEnv.length > 0

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 flex items-center gap-2">
        <span className="inline-flex size-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          SA
        </span>
        <span className="font-semibold">Smart Attendance</span>
      </div>

      <SetupNotice missing={missingSupabaseEnv} />

      <Card className="space-y-4">
        <div>
          <h1 className="text-lg font-semibold">Sign in</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Your attendance data is private to your account.
          </p>
        </div>

        <form className="space-y-3" onSubmit={(event) => event.preventDefault()}>
          <Input id="email" label="College email" type="email" autoComplete="email" />
          <Input
            id="password"
            label="Password"
            type="password"
            autoComplete="current-password"
          />
          <Button type="submit" className="w-full" disabled={notReady}>
            Sign in
          </Button>
        </form>

        <p className="text-xs text-ink-muted">
          {notReady
            ? 'Sign-in turns on when the Supabase keys are added. No account is created yet.'
            : 'Authentication is wired in the next step.'}
        </p>
      </Card>
    </div>
  )
}
