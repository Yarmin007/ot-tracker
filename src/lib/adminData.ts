import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { isAllowedEmail } from '@/lib/schoolEmail';
import { titleCase } from '@/lib/text';
import { getViewer, kindOf } from '@/lib/viewer';
import type { Role } from '@/lib/roles';
import type { StaffRow } from '@/components/admin/shared';
import { isTestUser } from '@/lib/testAccounts';

export const PAGE = 1000; // Supabase returns at most 1000 rows per request

/** The signed-in admin and the service-role client; sends anyone else away. */
export async function requireAdmin(locale: string) {
  const viewer = await getViewer();
  if (!viewer) redirect(`/${locale}/login`);
  if (viewer.role !== 'admin') redirect(`/${locale}/dashboard`);
  const admin = createAdminClient();
  if (!admin) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  return { myId: viewer.userId, admin };
}

/**
 * Everyone who has signed up, with profile, role and LT. `withCounts` also
 * counts each person's entries (for the Staff page). Test accounts are left
 * out unless `viewerId` is one of them (`hidden` tells which ids those are).
 */
export async function loadStaff(admin: SupabaseClient, { withCounts = false, viewerId }: { withCounts?: boolean; viewerId: string }) {
  const users: { id: string; email?: string; app_metadata?: Record<string, unknown> }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error(error.message);
    users.push(...data.users);
    if (data.users.length < PAGE) break;
  }
  // lt_id comes with the "profile LT" migration; work without it until that's run.
  const withLt = await admin.from('profiles').select('id, full_name, designation, avatar_url, lt_id, record_card_no');
  const ltReady = !withLt.error;
  const profiles: { id: string; full_name: string | null; designation: string | null; avatar_url: string | null; lt_id?: string | null; record_card_no?: string | null }[] =
    (ltReady ? withLt.data : (await admin.from('profiles').select('id, full_name, designation, avatar_url')).data) ?? [];
  const { data: roles } = await admin.from('user_roles').select('user_id, role');
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const roleById = new Map((roles ?? []).map((r) => [r.user_id as string, r.role as Role]));
  const emailById = new Map(users.map((u) => [u.id, u.email]));
  const testIds = new Set(users.filter((u) => isTestUser({ app_metadata: u.app_metadata ?? {} })).map((u) => u.id));
  const hiddenIds: ReadonlySet<string> = testIds.has(viewerId) ? new Set() : testIds;
  const hidden = (id: string) => hiddenIds.has(id);
  /** The office account isn't a person: no overtime, no LT. */
  const isOffice = (id: string) => kindOf(roleById.get(id) ?? 'teacher', emailById.get(id)) === 'office';

  const slipCount = new Map<string, number>();
  if (withCounts) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin.from('overtime_slips').select('user_id').order('id').range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const s of data ?? []) slipCount.set(s.user_id, (slipCount.get(s.user_id) ?? 0) + 1);
      if (!data || data.length < PAGE) break;
    }
  }

  const staff: StaffRow[] = users
    .filter((u) => !hidden(u.id))
    .map((u) => {
      const p = profileById.get(u.id);
      const role = roleById.get(u.id) ?? 'teacher';
      return {
        id: u.id,
        email: u.email ?? '',
        name: p?.full_name?.trim() || '',
        designation: titleCase(p?.designation),
        avatarUrl: p?.avatar_url ?? null,
        cardNo: String(p?.record_card_no ?? '').trim(),
        office: isOffice(u.id),
        ltId: !isOffice(u.id) && p?.lt_id && roleById.get(p.lt_id) === 'lt' && !hidden(p.lt_id) ? p.lt_id : null,
        slips: slipCount.get(u.id) ?? 0,
        role,
        // Non-school accounts without a role (and not on the allowed list) can't sign in.
        blocked: !isAllowedEmail(u.email) && role === 'teacher',
      };
    })
    .sort((a, b) => Number(a.blocked) - Number(b.blocked) || (a.name || a.email).localeCompare(b.name || b.email));

  return { staff, ltReady, isOffice, hidden };
}
