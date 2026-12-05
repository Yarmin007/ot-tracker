import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRole } from '@/lib/roles';

/**
 * Whose OT sheet to show. Everyone sees their own; the admin can also open
 * anyone's (?user=<id>), read with the service-role client.
 */
export async function sheetOwner(supabase: SupabaseClient, myId: string, requested: string | null | undefined) {
  if (!requested || requested === myId || !/^[0-9a-f-]{36}$/i.test(requested)) return { db: supabase, userId: myId, other: false };
  if ((await getRole(supabase, myId)) !== 'admin') return null;
  const admin = createAdminClient();
  if (!admin) return null;
  return { db: admin, userId: requested, other: true };
}

/**
 * The admin looking at someone else's sheet sees approved entries only; on
 * your own sheet, entries your LT sent back are left off.
 */
export function approvedOnly<Q extends { eq: (column: string, value: string) => Q; or: (filters: string) => Q }>(query: Q, other: boolean): Q {
  return other ? query.eq('status', 'Approved') : query.or('status.is.null,status.neq.Rejected');
}
