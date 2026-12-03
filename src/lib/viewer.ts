import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getRole, type Role } from '@/lib/roles';
import { isSchoolEmail } from '@/lib/schoolEmail';

/**
 * What kind of account is looking:
 *  - staff:  a teacher or LT (their own overtime)
 *  - admin:  a staff member who is also an admin (their own overtime + Admin)
 *  - office: the school office's admin account (not a school email, so not a
 *            person on the payroll): Admin and Settings only
 */
export type Kind = 'staff' | 'admin' | 'office';

export const kindOf = (role: Role, email: string | null | undefined): Kind =>
  role !== 'admin' ? 'staff' : isSchoolEmail(email) ? 'admin' : 'office';

/** The signed-in user (null when signed out). Looked up once per page. */
export const getViewer = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) return null;
  const email = data?.claims?.email as string | undefined;
  const role = await getRole(supabase, userId);
  return { supabase, userId, email, role, kind: kindOf(role, email) };
});
