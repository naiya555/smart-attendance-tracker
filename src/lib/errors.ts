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
  if (lower.includes('invalid_invite_code')) {
    return 'That invite code does not match any class. Check it and try again.'
  }
  if (lower.includes('unknown_semester')) {
    return 'That semester does not belong to your account.'
  }
  if (lower.includes('not_class_owner')) {
    return 'Only the group owner can do that.'
  }
  if (lower.includes('owner_cannot_leave')) {
    return 'The owner cannot leave the group. Remove the members first.'
  }
  if (lower.includes('owner_role_locked')) {
    return 'The owner role cannot be changed.'
  }
  if (lower.includes('not_a_member')) {
    return 'You are not a member of this group.'
  }
  if (lower.includes('duplicate key') && lower.includes('invite_code')) {
    return 'That invite code is already in use. Try again.'
  }
  return message
}
