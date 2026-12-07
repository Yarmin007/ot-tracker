import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { titleCase } from '@/lib/text';
import { getViewer } from '@/lib/viewer';
import { hiddenFor } from '@/lib/testAccounts';

export const PAGE = 1000; // Supabase returns at most 1000 rows per request

/** Entries sent to the supervisor and not checked yet (drafts aren't sent). */
export const WAITING = 'status.eq.Pending';

export type TeamMember = { id: string; name: string; designation: string; avatarUrl: string | null; cardNo: string };

/** The signed-in LT and the service-role client; sends anyone else away. */
export async function requireLt(locale: string) {
  const viewer = await getViewer();
  if (!viewer) redirect(`/${locale}/login`);
  if (viewer.role !== 'lt') redirect(`/${locale}/dashboard`);
  const admin = createAdminClient();
  if (!admin) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  return { myId: viewer.userId, admin };
}

/** The staff who have chosen this LT (or been put under them by the office). */
export async function loadTeam(admin: SupabaseClient, ltId: string): Promise<TeamMember[]> {
  const [{ data, error }, hide] = await Promise.all([
    admin.from('profiles').select('id, full_name, designation, avatar_url, record_card_no').eq('lt_id', ltId),
    hiddenFor(admin, ltId),
  ]);
  if (error) return [];
  return (data ?? [])
    .filter((p) => p.id !== ltId && !hide.has(p.id))
    .map((p) => ({ id: p.id, name: p.full_name?.trim() || '', designation: titleCase(p.designation), avatarUrl: p.avatar_url ?? null, cardNo: String(p.record_card_no ?? '').trim() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** How many entries are waiting for this LT (for the badge on the menu). Looked up once per page. */
export const countWaiting = cache(async (ltId: string): Promise<number> => {
  const admin = createAdminClient();
  if (!admin) return 0;
  const team = await loadTeam(admin, ltId);
  if (!team.length) return 0;
  const { count } = await admin
    .from('overtime_slips')
    .select('id', { count: 'exact', head: true })
    .in('user_id', team.map((m) => m.id))
    .or(WAITING);
  return count ?? 0;
});
