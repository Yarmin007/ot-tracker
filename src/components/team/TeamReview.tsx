"use client";

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/Avatar';
import { Duration } from '@/components/Duration';
import { panel } from '@/components/admin/shared';
import { reviewEntries, type Decision } from '@/app/[locale]/(app)/team/actions';
import { DAY_KEYS, MONTH_KEYS, formatDuration, getPeriodRange, parseDateOnly } from '@/lib/ot';
import { buzz } from '@/lib/haptics';

export type TeamEntry = {
  id: string;
  userId: string;
  date: string;
  start: string;
  end: string;
  reason: string;
  holiday: boolean;
  /** Overtime this entry counts for (after the day's first 2 hours, 6 on Saturdays). */
  otMinutes: number;
  status: 'Pending' | 'Approved' | 'Rejected';
};

export type TeamRow = {
  id: string;
  name: string;
  designation: string;
  avatarUrl: string | null;
  /** Entries waiting (any month). */
  waiting: number;
  /** Approved overtime in the chosen sheet month, in minutes. */
  approvedWorking: number;
  approvedHoliday: number;
};

type Tab = 'waiting' | 'checked' | 'staff';

/** How long "Undo" is offered after approving or sending back. */
const UNDO_MS = 6000;

const hm0 = (minutes: number) => formatDuration(minutes) || '0:00';
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

function shiftPeriod(id: string, by: number) {
  const [y, m] = id.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const ICON = {
  check: 'M5 13l4 4L19 7',
  back: 'M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6',
  hourglass: 'M12 6v6l4 2M6 3h12M6 21h12M7 3c0 4 5 5 5 9s-5 5-5 9m10-18c0 4-5 5-5 9s5 5 5 9',
  clock: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  sun: 'M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z',
  people: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  done: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
};
const Icon = ({ d, className = 'w-5 h-5', width = 2 }: { d: string; className?: string; width?: number }) => (
  <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={width} d={d} />
  </svg>
);

export function TeamReview({
  locale,
  team,
  entries,
  period,
  currentPeriod,
  today,
}: {
  locale: string;
  team: TeamRow[];
  entries: TeamEntry[];
  period: string;
  currentPeriod: string;
  today: string;
}) {
  const t = useTranslations('Team');
  const ta = useTranslations('Admin');
  const to = useTranslations('Overtime');
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [tab, setTab] = useState<Tab>('waiting');
  /** Entries being saved: hidden from their list straight away. */
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ ids: string[]; decision: Decision; key: number } | null>(null);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const person = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  // Waiting: oldest first, grouped by person. Checked: this sheet month, newest first.
  const waiting = entries.filter((e) => e.status === 'Pending' && !busy.has(e.id)).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const groups = team
    .map((m) => ({ m, list: waiting.filter((e) => e.userId === m.id) }))
    .filter((g) => g.list.length);
  const checked = entries
    .filter((e) => e.status !== 'Pending' && !busy.has(e.id))
    .sort((a, b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start));

  const decide = (ids: string[], decision: Decision, offerUndo = true) => {
    if (!ids.length) return;
    buzz();
    setError(null);
    setUndo(null);
    setBusy((b) => new Set([...b, ...ids]));
    startTransition(async () => {
      const r = await reviewEntries(ids, decision);
      if (r.ok) {
        if (offerUndo) setUndo({ ids, decision, key: Date.now() });
      } else {
        setError(t('saveFailed'));
      }
      router.refresh();
      setBusy((b) => {
        const next = new Set(b);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    });
  };

  // Sheet month label and switcher, e.g. "16 Nov – 15 Dec 2026".
  const { year, month, prevYear, prevMonth, start, end } = getPeriodRange(period);
  const prev = to(`months.${MONTH_KEYS[prevMonth]}`);
  const cur = to(`months.${MONTH_KEYS[month]}`);
  const periodLabel =
    locale === 'dv'
      ? `${prev}${prevYear !== year ? ` ${prevYear}` : ''} 16 – ${cur} 15، ${year}`
      : `16 ${prev}${prevYear !== year ? ` ${prevYear}` : ''} – 15 ${cur} ${year}`;
  const href = (per: string) => `/${locale}/team${per !== currentPeriod ? `?period=${per}` : ''}`;
  const totalDays = daysBetween(start, end) + 1;
  const dayNo = today < start ? 0 : today > end ? totalDays : daysBetween(start, today) + 1;
  const progressText =
    today < start ? ta('notStarted') : today > end ? ta('closed') : `${ta('dayOf', { d: dayNo, n: totalDays })} · ${ta('daysLeft', { n: totalDays - dayNo })}`;

  const arrow = (dir: -1 | 1) => (
    <Link
      href={href(shiftPeriod(period, dir))}
      replace
      scroll={false}
      aria-label={dir < 0 ? ta('prevMonth') : ta('nextMonth')}
      className="w-10 self-stretch shrink-0 flex items-center justify-center text-gray-400 hover:text-gray-900 hover:bg-gray-50"
    >
      <Icon d={dir < 0 ? 'M15 19l-7-7 7-7' : 'M9 5l7 7-7 7'} className="w-4.5 h-4.5 rtl:-scale-x-100" width={2.4} />
    </Link>
  );

  const waitingCount = waiting.length;
  const working = team.reduce((a, r) => a + r.approvedWorking, 0);
  const holiday = team.reduce((a, r) => a + r.approvedHoliday, 0);

  const stat = (n: number, icon: string, tile: string, label: string, value: React.ReactNode, sub: string, onClick?: () => void) => {
    const body = (
      <>
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-semibold text-gray-500 leading-snug" style={{ textAlign: 'start' }}>{label}</p>
          <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${tile}`} aria-hidden="true">
            <Icon d={icon} />
          </span>
        </div>
        <p className="mt-2 text-3xl leading-none font-bold tracking-tight" style={{ textAlign: 'start' }}>{value}</p>
        <p className="mt-2.5 text-xs text-gray-500 truncate" style={{ textAlign: 'start' }}>{sub}</p>
      </>
    );
    const cls = `${panel} rise rise-${n} block w-full p-4 sm:p-5 min-w-0`;
    return onClick ? (
      <button type="button" onClick={onClick} className={`${cls} cursor-pointer hover:border-gray-300 hover:shadow-md transition-shadow`}>{body}</button>
    ) : (
      <div className={cls}>{body}</div>
    );
  };

  /** "Thu · 3 Dec" style date block. */
  const dateBlock = (e: TeamEntry) => {
    const { day, month: mo, weekday } = parseDateOnly(e.date);
    return (
      <div className={`shrink-0 w-12 text-center rounded-xl py-1.5 ${e.holiday ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-gray-800'}`}>
        <div className="text-lg font-extrabold leading-tight tabular-nums">{day}</div>
        <div className="text-[11px] font-semibold">{to(`months.${MONTH_KEYS[mo]}`)}</div>
        <span className="sr-only">{to(`days.${DAY_KEYS[weekday]}`)}</span>
      </div>
    );
  };
  const meta = (e: TeamEntry) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500 font-semibold">
      <span>{to(`days.${DAY_KEYS[parseDateOnly(e.date).weekday]}`)}</span>
      <span className="rounded-lg bg-gray-100 text-gray-700 px-2 py-0.5 text-xs tabular-nums font-bold" dir="ltr">{e.start}–{e.end}</span>
      {e.holiday && <span className="rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold px-2 py-0.5">{to('holidayBadge')}</span>}
    </div>
  );
  const ot = (e: TeamEntry) => (
    <div className="shrink-0 text-end">
      <div className={`text-base font-extrabold ${e.otMinutes ? (e.holiday ? 'text-amber-700' : 'text-[#991525]') : 'text-gray-400'}`}>
        <Duration minutes={e.otMinutes} unitClass="text-xs" />
      </div>
      {e.otMinutes > 0 && <div className="text-[11px] font-semibold text-gray-500">{to('otShort')}</div>}
    </div>
  );
  const btn = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 h-10 text-sm font-bold transition-colors cursor-pointer disabled:opacity-50';

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'waiting', label: t('tabWaiting'), count: waitingCount },
    { key: 'checked', label: t('tabChecked') },
    { key: 'staff', label: t('tabStaff'), count: team.length },
  ];

  const switcher = (
    <div className="flex items-stretch w-full sm:w-auto rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      {arrow(-1)}
      <div className="flex-1 sm:min-w-64 px-3 py-2 text-center border-x border-gray-100">
        <p className="text-sm font-bold text-gray-900 whitespace-nowrap">{periodLabel}</p>
        <div className="mt-1 flex items-center justify-center gap-2 text-[11px] text-gray-500">
          <span className="whitespace-nowrap">{progressText}</span>
          {period === currentPeriod && (
            <span className="w-14 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
              <span className="block h-full rounded-full bg-[#991525]" style={{ width: `${(dayNo / totalDays) * 100}%` }} />
            </span>
          )}
        </div>
      </div>
      {arrow(1)}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="rise flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-900">{t('title')}</h1>
        {switcher}
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {stat(
          1,
          ICON.hourglass,
          'bg-amber-100 text-amber-700',
          t('kpiWaiting'),
          <span className={`tabular-nums ${waitingCount ? 'text-amber-600' : 'text-gray-400'}`}>{waitingCount}</span>,
          waitingCount ? t('fromPeople', { n: groups.length }) : ta('nothingWaiting'),
          () => setTab('waiting'),
        )}
        {stat(2, ICON.clock, 'bg-[#991525]/10 text-[#991525]', ta('kpiWorking'), <Time m={working} />, ta('approvedOnly'))}
        {stat(3, ICON.sun, 'bg-[#fdf301]/40 text-[#7a6f00]', ta('kpiHoliday'), <Time m={holiday} />, ta('approvedOnly'))}
        {stat(
          4,
          ICON.people,
          'bg-gray-100 text-gray-600',
          t('kpiStaff'),
          <span className={`tabular-nums ${team.length ? 'text-gray-900' : 'text-gray-400'}`}>{team.length}</span>,
          t('underYou'),
          () => setTab('staff'),
        )}
      </div>

      <div className="rise rise-5 space-y-4">
        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" className="grid grid-cols-3 sm:inline-grid gap-1 p-1 rounded-xl bg-gray-200/60 w-full sm:w-auto">
            {tabs.map((x) => (
              <button
                key={x.key}
                type="button"
                role="tab"
                aria-selected={tab === x.key}
                onClick={() => setTab(x.key)}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 sm:px-4 py-2 text-sm font-bold cursor-pointer transition-colors min-w-0 ${
                  tab === x.key ? 'bg-white text-[#991525] shadow-sm' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <span className="truncate">{x.label}</span>
                {x.count !== undefined && x.count > 0 && (
                  <span className={`rounded-full px-1.5 text-[11px] leading-5 tabular-nums ${x.key === 'waiting' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'}`}>{x.count}</span>
                )}
              </button>
            ))}
          </div>
          {tab === 'waiting' && waitingCount > 1 && (
            <button type="button" onClick={() => decide(waiting.map((e) => e.id), 'Approved')} className={`${btn} w-full sm:w-auto bg-[#991525] text-white hover:bg-[#7d111e] shadow-sm`}>
              <Icon d={ICON.check} className="w-4.5 h-4.5" width={2.6} />
              {t('approveAll', { n: waitingCount })}
            </button>
          )}
        </div>

        {error && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm font-semibold">{error}</p>}

        {tab === 'waiting' &&
          (!team.length ? (
            <Empty icon={ICON.people} title={t('noTeam')} text={t('noTeamText')} />
          ) : !groups.length ? (
            <Empty icon={ICON.done} title={t('allDone')} text={t('allDoneText')} good />
          ) : (
            <div className="space-y-4">
              {groups.map(({ m, list }) => (
                <section key={m.id} className={`${panel} overflow-hidden`}>
                  <header className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-gray-100 bg-gray-50/60">
                    <Avatar src={m.avatarUrl} name={m.name} className="w-10 h-10 text-xs shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-gray-900 truncate">{m.name}</p>
                      <p className="text-xs text-gray-500 break-words">
                        {[m.designation, ta('entriesShort', { n: list.length })].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {list.length > 1 && (
                      <button
                        type="button"
                        onClick={() => decide(list.map((e) => e.id), 'Approved')}
                        className={`${btn} shrink-0 border border-green-200 bg-green-50 text-green-800 hover:bg-green-100`}
                      >
                        <Icon d={ICON.check} className="w-4 h-4" width={2.6} />
                        <span className="hidden sm:inline">{t('approveAllShort')}</span>
                        <span className="sm:hidden">{t('all')}</span>
                      </button>
                    )}
                  </header>
                  <ul className="divide-y divide-gray-100">
                    {list.map((e) => (
                      <li key={e.id} className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {dateBlock(e)}
                          <div className="flex-1 min-w-0">
                            {meta(e)}
                            <p className="text-gray-900 font-semibold leading-snug mt-1 break-words">{e.reason}</p>
                          </div>
                          {ot(e)}
                        </div>
                        <div className="flex items-center gap-2 md:shrink-0 ps-15 md:ps-0">
                          <button type="button" onClick={() => decide([e.id], 'Rejected')} className={`${btn} flex-1 md:flex-none text-gray-600 border border-gray-200 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200`}>
                            <Icon d={ICON.back} className="w-4 h-4 rtl:-scale-x-100" />
                            {t('sendBack')}
                          </button>
                          <button type="button" onClick={() => decide([e.id], 'Approved')} className={`${btn} flex-1 md:flex-none bg-green-700 text-white hover:bg-green-800 shadow-sm`}>
                            <Icon d={ICON.check} className="w-4.5 h-4.5" width={2.6} />
                            {t('approve')}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}

        {tab === 'checked' &&
          (!checked.length ? (
            <Empty icon={ICON.check} title={t('noneChecked')} text={t('noneCheckedText')} />
          ) : (
            <ul className={`${panel} divide-y divide-gray-100 overflow-hidden`}>
              {checked.map((e) => {
                const m = person.get(e.userId);
                const ok = e.status === 'Approved';
                return (
                  <li key={e.id} className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      {dateBlock(e)}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Avatar src={m?.avatarUrl} name={m?.name} className="w-6 h-6 text-[10px] shrink-0" />
                            <span className="font-bold text-gray-900 truncate">{m?.name}</span>
                          </span>
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${ok ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'}`}>
                            <Icon d={ok ? ICON.check : ICON.back} className="w-3 h-3 rtl:-scale-x-100" width={3} />
                            {ok ? t('approved') : t('sentBack')}
                          </span>
                        </div>
                        <div className="mt-1">{meta(e)}</div>
                        <p className="text-gray-700 text-sm leading-snug mt-1 break-words">{e.reason}</p>
                      </div>
                      {ot(e)}
                    </div>
                    <div className="flex md:shrink-0 ps-15 md:ps-0">
                      <button type="button" onClick={() => decide([e.id], 'Pending', false)} className={`${btn} flex-1 md:flex-none text-gray-600 border border-gray-200 bg-white hover:bg-gray-50 hover:text-gray-900`}>
                        {t('reopen')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ))}

        {tab === 'staff' &&
          (!team.length ? (
            <Empty icon={ICON.people} title={t('noTeam')} text={t('noTeamText')} />
          ) : (
            <div className={`${panel} overflow-hidden`}>
              <table className="w-full text-sm">
                <thead className="bg-gray-50/60 border-b border-gray-100">
                  <tr>
                    <th className="px-4 sm:px-5 py-2.5 text-xs font-semibold text-gray-500 text-start">{ta('colName')}</th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-gray-500 text-end hidden sm:table-cell">{t('colWaiting')}</th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-gray-500 text-end">{ta('colWorking')}</th>
                    <th className="px-4 sm:px-5 py-2.5 text-xs font-semibold text-gray-500 text-end">{ta('colHoliday')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {team.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 sm:px-5 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar src={r.avatarUrl} name={r.name} className="w-9 h-9 text-xs shrink-0" />
                          <div className="min-w-0">
                            <p className="font-bold text-gray-900 break-words">{r.name || ta('noDetails')}</p>
                            <p className="text-xs text-gray-500 break-words">{r.designation}</p>
                            {r.waiting > 0 && (
                              <p className="sm:hidden mt-0.5 text-xs font-semibold text-amber-700">{ta('waitingEntries', { n: r.waiting })}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-end hidden sm:table-cell">
                        {r.waiting > 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 whitespace-nowrap">
                            <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                            {ta('entriesShort', { n: r.waiting })}
                          </span>
                        ) : (
                          <span className="text-gray-400">–</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-end font-semibold"><Time m={r.approvedWorking} /></td>
                      <td className="px-4 sm:px-5 py-3 text-end font-semibold"><Time m={r.approvedHoliday} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </div>

      {/* "Approved · Undo" (above the phones' bottom bar) */}
      {undo && (
        <div className="print:hidden fixed inset-x-0 z-50 px-4 flex justify-center bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 pointer-events-none">
          <div role="status" className="pointer-events-auto w-full max-w-sm overflow-hidden rounded-2xl bg-gray-900 text-white shadow-xl animate-[sheet-up_.2s_ease-out]">
            <div className="flex items-center justify-between gap-3 ps-4 pe-2 py-2">
              <span className="text-sm font-semibold">
                {undo.decision === 'Approved' ? t('doneApproved', { n: undo.ids.length }) : t('doneSentBack', { n: undo.ids.length })}
              </span>
              <button
                type="button"
                onClick={() => decide(undo.ids, 'Pending', false)}
                className="px-3 py-2 rounded-xl text-sm font-extrabold text-amber-300 hover:bg-white/10 cursor-pointer"
              >
                {to('undo')}
              </button>
            </div>
            <div key={undo.key} className="h-1 bg-amber-300/80 origin-left rtl:origin-right animate-[undo-timer_6s_linear_forwards]" aria-hidden="true" />
          </div>
        </div>
      )}
    </div>
  );
}

/** A time; 0:00 faded. */
const Time = ({ m }: { m: number }) => (
  <span className={`tabular-nums ${m ? 'text-gray-900' : 'text-gray-400'}`} dir="ltr">
    {hm0(m)}
  </span>
);

function Empty({ icon, title, text, good = false }: { icon: string; title: string; text: string; good?: boolean }) {
  return (
    <div className={`${panel} px-6 py-12 text-center`}>
      <span className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${good ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`} aria-hidden="true">
        <Icon d={icon} className="w-7 h-7" />
      </span>
      <h2 className="mt-4 text-base font-bold text-gray-900">{title}</h2>
      <p className="mt-1 text-sm text-gray-500 max-w-sm mx-auto">{text}</p>
    </div>
  );
}
