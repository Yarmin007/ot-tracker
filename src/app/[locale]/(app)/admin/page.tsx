import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getHolidays, getRole, type Role } from '@/lib/roles';
import { breakdownAll, getPeriodId, getPeriodRange, isValidPeriodId, todayInMaldives } from '@/lib/ot';
import { isSchoolEmail } from '@/lib/schoolEmail';
import { AdminClient, type StaffRow, type TotalRow } from '@/components/AdminClient';

type SlipRow = { user_id: string; date: string; start_time: string; end_time: string; is_holiday: boolean | null; status: string | null };

const PAGE = 1000;

/**
 * Office view: everyone who has signed up (and their roles), everyone's
 * overtime per sheet month, and the school holidays. Admins only.
 */
export default async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string; period?: string }>;
}) {
  const { locale } = await params;
  const { tab: tabParam, period: periodParam } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const myId = claims?.claims?.sub as string | undefined;
  if (!myId) redirect(`/${locale}/login`);
  if ((await getRole(supabase, myId)) !== 'admin') redirect(`/${locale}/dashboard`);

  const admin = createAdminClient();
  if (!admin) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');

  const tab = tabParam === 'staff' || tabParam === 'holidays' ? tabParam : 'totals';
  const currentPeriod = getPeriodId(todayInMaldives());
  const period = isValidPeriodId(periodParam) ? periodParam : currentPeriod;

  // Everyone's account, profile and role.
  const users: { id: string; email?: string; created_at: string; last_sign_in_at?: string | null }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error(error.message);
    users.push(...data.users);
    if (data.users.length < PAGE) break;
  }
  const [{ data: profiles }, { data: roles }, holidays] = await Promise.all([
    admin.from('profiles').select('id, full_name, designation, avatar_url'),
    admin.from('user_roles').select('user_id, role'),
    getHolidays(admin),
  ]);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const roleById = new Map((roles ?? []).map((r) => [r.user_id, r.role as Role]));

  // All entries (only the columns needed), in pages.
  const slips: SlipRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('overtime_slips')
      .select('user_id, date, start_time, end_time, is_holiday, status')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    slips.push(...((data ?? []) as SlipRow[]));
    if (!data || data.length < PAGE) break;
  }
  const slipCount = new Map<string, number>();
  for (const s of slips) slipCount.set(s.user_id, (slipCount.get(s.user_id) ?? 0) + 1);

  const staff: StaffRow[] = users
    .map((u) => {
      const p = profileById.get(u.id);
      const role = roleById.get(u.id) ?? 'teacher';
      return {
        id: u.id,
        email: u.email ?? '',
        name: p?.full_name?.trim() || '',
        designation: p?.designation?.trim() || '',
        avatarUrl: p?.avatar_url ?? null,
        joined: u.created_at,
        lastSignIn: u.last_sign_in_at ?? null,
        slips: slipCount.get(u.id) ?? 0,
        role,
        // Non-school accounts without a role can't sign in any more.
        blocked: !isSchoolEmail(u.email) && role === 'teacher',
      };
    })
    .sort((a, b) => Number(a.blocked) - Number(b.blocked) || (a.name || a.email).localeCompare(b.name || b.email));

  // Overtime per person for the chosen sheet month. Each day's first 2 hours
  // (6 on Saturdays) are shared by all that day's entries, so work them out
  // over all entries, then add up approved and waiting ones separately.
  const { start, end } = getPeriodRange(period);
  const byUser = new Map<string, SlipRow[]>();
  for (const s of slips) {
    if (s.date < start || s.date > end) continue;
    byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  }
  const totals: TotalRow[] = [...byUser.entries()]
    .map(([id, list]) => {
      const row = { id, approvedWorking: 0, approvedHoliday: 0, pending: 0, entries: list.length };
      for (const [slip, b] of breakdownAll(list)) {
        if (slip.status === 'Approved') {
          if (b.holiday) row.approvedHoliday += b.otMinutes;
          else row.approvedWorking += b.otMinutes;
        } else if (slip.status !== 'Rejected') row.pending += b.otMinutes;
      }
      const s = staff.find((x) => x.id === id);
      return { ...row, name: s?.name || s?.email || '', designation: s?.designation ?? '', avatarUrl: s?.avatarUrl ?? null };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <AdminClient
        locale={locale}
        tab={tab}
        myId={myId}
        staff={staff}
        totals={totals}
        period={period}
        currentPeriod={currentPeriod}
        holidays={holidays}
        today={todayInMaldives()}
      />
    </main>
  );
}
