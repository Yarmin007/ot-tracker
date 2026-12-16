import { getHolidays } from '@/lib/roles';
import { breakdownAll, getPeriodId, getPeriodRange, isValidPeriodId, todayInMaldives } from '@/lib/ot';
import { PAGE, loadStaff, requireAdmin } from '@/lib/adminData';
import { AdminDashboard, type TotalRow } from '@/components/admin/AdminDashboard';
import { getSheetLocks } from '@/lib/sheetLocks';

type SlipRow = {
  id: string;
  user_id: string;
  date: string;
  start_time: string;
  end_time: string;
  is_holiday: boolean | null;
  status: string | null;
};

/** Office dashboard: everyone's approved overtime per sheet month. Admins only. */
export default async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { locale } = await params;
  const { period: periodParam } = await searchParams;
  const { admin, myId } = await requireAdmin(locale);
  const currentPeriod = getPeriodId(todayInMaldives());
  const period = isValidPeriodId(periodParam) ? periodParam : currentPeriod;
  const [{ staff, ltReady, isOffice, hidden }, holidays, locks] = await Promise.all([loadStaff(admin, { viewerId: myId }), getHolidays(admin), getSheetLocks(admin)]);

  const { start, end } = getPeriodRange(period);
  // The office account isn't a person: its entries (if any) don't count. Nor do test accounts (for real staff).
  const notAdmin = (s: { user_id: string }) => !isOffice(s.user_id) && !hidden(s.user_id);

  // The chosen sheet month's entries. Read in pages: a request stops at 1000 rows.
  const slips: SlipRow[] = [];
  const loading = (async () => {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin
        .from('overtime_slips')
        .select('id, user_id, date, start_time, end_time, is_holiday, status')
        .gte('date', start)
        .lte('date', end)
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      slips.push(...((data ?? []) as SlipRow[]).filter(notAdmin));
      if (!data || data.length < PAGE) break;
    }
  })();
  await loading;

  // Saved but never sent to a supervisor (they don't count until they're sent and approved).
  const notSent = slips.filter((s) => s.status === 'Draft').length;

  // Approved overtime per person for the chosen sheet month, and how many of
  // their entries are still waiting for the LT. Each day's first 2 hours (6 on
  // Saturdays) are shared by all that day's entries, so the split is worked
  // out over the approved entries only (the official sheet).
  const byUser = new Map<string, SlipRow[]>();
  for (const s of slips) {
    // Drafts aren't sent yet and sent-back entries don't count.
    if (s.status !== 'Approved' && s.status !== 'Pending') continue;
    byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  }
  const totals: TotalRow[] = [...byUser.entries()]
    .map(([id, list]) => {
      const row = { id, approvedWorking: 0, approvedHoliday: 0, waiting: 0 };
      const approved = list.filter((s) => s.status === 'Approved');
      row.waiting = list.length - approved.length;
      for (const [, b] of breakdownAll(approved)) {
        if (b.holiday) row.approvedHoliday += b.otMinutes;
        else row.approvedWorking += b.otMinutes;
      }
      const st = staff.find((x) => x.id === id);
      return { ...row, name: st?.name || st?.email || '', designation: st?.designation ?? '', avatarUrl: st?.avatarUrl ?? null, cardNo: st?.cardNo ?? '', ltId: st?.ltId ?? null };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <AdminDashboard
        locale={locale}
        ltReady={ltReady}
        staff={staff}
        totals={totals}
        period={period}
        currentPeriod={currentPeriod}
        holidays={holidays}
        today={todayInMaldives()}
        lockedAt={locks.find((l) => l.periodId === period)?.lockedAt ?? null}
        notSent={notSent}
        firstName={(staff.find((x) => x.id === myId && !x.office)?.name ?? '').split(/\s+/)[0]}
      />
    </main>
  );
}
