import { cache } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * Test accounts: marked in Supabase with app_metadata.test = true (set with the
 * server key, never in the code). They are left out of every list of people
 * (supervisors to choose, office screens, a supervisor's staff) for everyone
 * except other test accounts, so real staff never see them.
 */
export const isTestUser = (u: Pick<User, 'app_metadata'>) => u.app_metadata?.test === true;

/** Ids of all test accounts (read once per request). */
export const getTestIds = cache(async (admin: SupabaseClient): Promise<ReadonlySet<string>> => {
  const ids = new Set<string>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) break; // can't tell: hide nothing rather than break the page
    for (const u of data.users) if (isTestUser(u)) ids.add(u.id);
    if (data.users.length < 1000) break;
  }
  return ids;
});

/** The ids this person shouldn't see: the test accounts, unless they are one themselves. */
export async function hiddenFor(admin: SupabaseClient, viewerId: string): Promise<ReadonlySet<string>> {
  const ids = await getTestIds(admin);
  return ids.has(viewerId) ? new Set() : ids;
}
