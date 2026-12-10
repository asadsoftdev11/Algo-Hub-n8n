export function authMessage(error: unknown, fallback: string): string {
  const info = error as { code?: string; name?: string } | null;
  switch (info?.code) {
    case 'weak_password':
      return 'Use at least 8 characters with a lowercase letter, an uppercase letter and a number.';
    case 'user_already_exists':
    case 'email_exists':
      return 'This email already has an account. Try signing in instead.';
    case 'invalid_credentials':
      return 'Your password is not correct.';
    case 'email_not_confirmed':
      return 'Please confirm your email first. Check your inbox.';
    case 'same_password':
      return 'Choose a password you have not used before.';
    case 'email_address_invalid':
      return 'Please enter a valid email address.';
    case 'email_address_not_authorized':
      return 'We cannot send email to this address yet. Please try another one.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (info?.name === 'AuthSessionMissingError') {
    return 'This link is no longer valid. Please request a new one.';
  }
  return fallback;
}
