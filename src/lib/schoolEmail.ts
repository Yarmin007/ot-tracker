/** Only school accounts may use the app. */
export const SCHOOL_DOMAIN = 'hamadschool.edu.mv';

export const isSchoolEmail = (email: string | null | undefined) =>
  !!email && email.trim().toLowerCase().endsWith(`@${SCHOOL_DOMAIN}`);

/**
 * School addresses, plus the few other addresses listed (comma separated) in
 * the server-only ALLOWED_EXTRA_EMAILS setting. Kept out of the code so the
 * addresses aren't published with it.
 */
export function isAllowedEmail(email: string | null | undefined) {
  if (isSchoolEmail(email)) return true;
  const extra = (process.env.ALLOWED_EXTRA_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return !!email && extra.includes(email.trim().toLowerCase());
}
