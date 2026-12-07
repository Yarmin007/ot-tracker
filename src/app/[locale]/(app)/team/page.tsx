import { breakdownAll, slipBreakdown, getPeriodId, getPeriodRange, isValidPeriodId, todayInMaldives } from '@/lib/ot';
import { PAGE, loadTeam, requireLt } from '@/lib/teamData';
import { TeamReview, type TeamEntry, type TeamRow } from '@/components/team/TeamReview';

type SlipRow = {
  id: string;
  user_id: string;
  date: string;
  start_time: string;
  end_time: string;
  reason: string | null;
  is_holiday: boolean | null;
  status: string | null;
};

const COLUMNS = 'id, user_id, date, start_time, end_time, reason, is_holiday, status';

/** Leading teachers: check the overtime of the staff under them. */
export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { locale } = await params;
  const { period: periodParam } = await searchParams;
  const { myId, admin } = await requireLt(locale);
  const today = todayInMaldives();
  const currentPeriod = getPeriodId(today);
  const period = isValidPeriodId(periodParam) ? periodParam : currentPeriod;
  const { start, end } = getPeriodRange(period);

  const [team, { data: me }] = await Promise.all([loadTeam(admin, myId), admin.from('profiles').select('full_name').eq('id', myId).maybeSingle()]);
  const firstName = (me?.full_name ?? '').trim().split(/\s+/)[0] ?? '';
  const ids = team.map((m) => m.id);

  /** Team entries matching a filter, read in pages (a request stops at 1000 rows). */
  const read = async (filter: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
    const rows: SlipRow[] = [];
    if (!ids.length) return rows;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await filter(base()).order('id').range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as SlipRow[]));
      if (!data || data.length < PAGE) return rows;
    }
  };
  // Drafts haven't been sent: the supervisor never sees them.
  function base() {
    return admin.from('overtime_slips').select(COLUMNS).in('user_id', ids).in('status', ['Pending', 'Approved', 'Rejected']);
  }

  // Everything still waiting (any month), then every entry from the oldest
  // waiting day on: a day's first 2 hours (6 on Saturdays) are shared by all
  // that day's entries, so an entry's overtime depends on the others.
  const waitingRows = await read((q) => q.eq('status', 'Pending'));
  const from = waitingRows.reduce((min, s) => (s.date < min ? s.date : min), start);
  const rows = await read((q) => q.gte('date', from));

  const byUser = new Map<string, SlipRow[]>();
  for (const s of rows) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

  const entries: TeamEntry[] = [];
  const totals: TeamRow[] = team.map((m) => {
    const list = byUser.get(m.id) ?? [];
    const counted = breakdownAll(list.filter((s) => s.status !== 'Rejected'));
    const row: TeamRow = { ...m, waiting: 0, approvedWorking: 0, approvedHoliday: 0 };
    for (const s of list) {
      const status = s.status === 'Approved' || s.status === 'Rejected' ? s.status : 'Pending';
      const inPeriod = s.date >= start && s.date <= end;
      if (status === 'Pending') row.waiting++;
      else if (!inPeriod) continue;
      // A sent-back entry isn't counted with the others: show its own overtime.
      const b = counted.get(s) ?? slipBreakdown(s);
      entries.push({
        id: s.id,
        userId: m.id,
        date: s.date,
        start: s.start_time.slice(0, 5),
        end: s.end_time.slice(0, 5),
        reason: s.reason ?? '',
        holiday: b.holiday,
        otMinutes: b.otMinutes,
        status,
      });
    }
    // The sheet month's approved overtime (worked out over approved entries only, like the office sees it).
    for (const b of breakdownAll(list.filter((s) => s.status === 'Approved' && s.date >= start && s.date <= end)).values()) {
      if (b.holiday) row.approvedHoliday += b.otMinutes;
      else row.approvedWorking += b.otMinutes;
    }
    return row;
  });

  return (
    <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <TeamReview locale={locale} team={totals} entries={entries} period={period} currentPeriod={currentPeriod} today={today} firstName={firstName} />
    </main>
  );
}
