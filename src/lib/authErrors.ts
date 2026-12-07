/**
 * Which "Auth" message to show for a sign-in error, so people see it in their
 * own language instead of the sign-in service's English text.
 */
export function authErrorKey(error: { message?: string; code?: string; status?: number }) {
  const text = `${error.code ?? ''} ${error.message ?? ''}`;
  if (error.status === 429 || /rate.?limit|too many/i.test(text)) return 'tooManyTries';
  if (/fetch|network|offline/i.test(text)) return 'offlineAuth';
  if (/same_password|different from the old/i.test(text)) return 'samePassword';
  if (/weak_password|at least \d+ characters/i.test(text)) return 'passwordTooShort';
  return 'authError';
}
