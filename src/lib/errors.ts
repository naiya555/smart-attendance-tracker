/** Turns a Supabase or network error into one clear sentence for the user. */
export function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  const lower = message.toLowerCase()

  if (lower.includes('invalid login credentials')) {
    return 'That email and password do not match an account.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirm your email address first. Check your inbox for the link.'
  }
  if (lower.includes('user already registered')) {
    return 'An account with this email already exists. Sign in instead.'
  }
  if (lower.includes('password should be at least')) {
    return 'Use a password with at least 8 characters.'
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Wait a minute and try again.'
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'No connection to the server. Check your internet and try again.'
  }
  if (lower.includes('email link is invalid or has expired')) {
    return 'This link has expired. Request a new reset email.'
  }
  return message
}
