"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/Avatar';
import { Duration } from '@/components/Duration';
import { reviewEntries, type Decision } from '@/app/[locale]/(app)/team/actions';
import { DAY_KEYS, MONTH_KEYS, getPeriodId, getPeriodRange, parseDateOnly, splitMinutes } from '@/lib/ot';
import { useCountUp } from '@/lib/useCountUp';
import { HelloHeader } from '@/components/HelloHeader';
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
  /** Record card number (shown when two people share a name). */
  cardNo: string;
  /** Entries waiting (any month). */
  waiting: number;
  /** Approved overtime in the chosen sheet month, in minutes. */
  approvedWorking: number;
  approvedHoliday: number;
};

/** How long "Undo" is offered after approving or sending back. */
const UNDO_MS = 6000;
/** How long a decided entry takes to slide away. */
const LEAVE_MS = 220;
/** Entries shown per person, and checked entries shown, before "Show all". */
const PER_PERSON = 3;
const CHECKED_SHOWN = 5;

/** Overtime as "3:30". */
const hhmm = (minutes: number) => {
  const { h, m } = splitMinutes(Math.max(0, Math.round(minutes)));
  return `${h}:${String(m).padStart(2, '0')}`;
};
/** Place in the "rise in" queue (see .home-in in globals.css). */
const queue = (i: number) => ({ '--i': i }) as React.CSSProperties;

const ICON = {
  check: 'M5 13l4 4L19 7',
  back: 'M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6',
  people: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  done: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
};
const Icon = ({ d, className = 'w-5 h-5', width = 2 }: { d: string; className?: string; width?: number }) => (
  <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={width} d={d} />
  </svg>
);

/**
 * The supervisor's Approvals screen, laid out like the staff home: what's
 * waiting for them first (one card per person), then this sheet month's
 * summary, what they've checked, and their staff.
 */
export function TeamReview({
  locale,
  team,
  entries,
  period,
  currentPeriod,
  today,
  firstName = '',
}: {
  locale: string;
  team: TeamRow[];
  entries: TeamEntry[];
  period: string;
  currentPeriod: string;
  today: string;
  firstName?: string;
}) {
  const t = useTranslations('Team');
  const ta = useTranslations('Admin');
  const to = useTranslations('Overtime');
  const router = useRouter();
  const [, startTransition] = useTransition();
  /** Entries being saved: off their list straight away. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** Entries sliding away (just before they're marked busy). */
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  // Long lists: a few entries per person until "Show all" is tapped.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [allChecked, setAllChecked] = useState(false);
  const toggle = (id: string) => setOpened((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [undo, setUndo] = useState<{ ids: string[]; decision: Decision; key: number } | null>(null);
  const leaveTimer = useRef(0);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  const person = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  // Waiting: oldest first, grouped by person. Checked: this sheet month, newest first.
  const waiting = entries.filter((e) => e.status === 'Pending' && !busy.has(e.id)).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const groups = team.map((m) => ({ m, list: waiting.filter((e) => e.userId === m.id) })).filter((g) => g.list.length);
  // Two people with the same name are told apart by their record card number.
  const sameName = new Set(team.map((m) => m.name).filter((n, i, all) => n && all.indexOf(n) !== i));
  const tag = (m: { name: string; cardNo: string }) => (sameName.has(m.name) && m.cardNo ? `#${m.cardNo}` : '');
  const checked = entries
    .filter((e) => e.status !== 'Pending' && !busy.has(e.id))
    .sort((a, b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start));

  const decide = (ids: string[], decision: Decision, offerUndo = true) => {
    if (!ids.length) return;
    buzz();
    setError(null);
    setUndo(null);
    // Slide the entries away, then take them off the list while saving.
    setLeaving((l) => new Set([...l, ...ids]));
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      setBusy((b) => new Set([...b, ...ids]));
      setLeaving((l) => {
        const next = new Set(l);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    }, LEAVE_MS);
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

  // The sheet month: a menu to switch, and how long until it closes.
  const label = (id: string) => {
    const { year, month, prevMonth } = getPeriodRange(id);
    const prev = to(`months.${MONTH_KEYS[prevMonth]}`);
    const cur = to(`months.${MONTH_KEYS[month]}`);
    const y = String(year) === currentPeriod.slice(0, 4) ? '' : ` ${year}`;
    return locale === 'dv' ? `${prev} 16 – ${cur} 15${y}` : `16 ${prev} – 15 ${cur}${y}`;
  };
  const periods = useMemo(() => {
    const ids = new Set<string>([currentPeriod, period]);
    // The last 12 sheet months.
    const [y, m] = currentPeriod.split('-').map(Number);
    for (let i = 1; i < 12; i++) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      ids.add(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    }
    return [...ids].sort((a, b) => b.localeCompare(a));
  }, [currentPeriod, period]);
  const goTo = (id: string) => router.replace(`/${locale}/team${id !== currentPeriod ? `?period=${id}` : ''}`, { scroll: false });

  const working = team.reduce((a, r) => a + r.approvedWorking, 0);
  const holiday = team.reduce((a, r) => a + r.approvedHoliday, 0);
  const waitingMinutes = waiting.filter((e) => getPeriodId(e.date) === period).reduce((n, e) => n + e.otMinutes, 0);
  const shownTotal = useCountUp(working + holiday);
  const shownWorking = useCountUp(working);
  const shownHoliday = useCountUp(holiday);
  const shownWaiting = useCountUp(waiting.length);

  /** One entry: date, what was done, its time, and overtime. */
  const row = (e: TeamEntry, extra?: React.ReactNode) => {
    const { day, month, weekday } = parseDateOnly(e.date);
    const otherSheet = getPeriodId(e.date) !== period;
    return (
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className={`shrink-0 w-13 text-center rounded-xl py-1 ${e.holiday ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-gray-900'}`}>
          <span className="block text-lg font-extrabold leading-tight">{day}</span>
          <span className="block text-[10.5px] font-semibold truncate px-0.5 text-gray-500">{to(`daysShort.${DAY_KEYS[weekday]}`)}</span>
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-bold leading-snug text-gray-900 break-words line-clamp-2">{e.reason}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs font-semibold text-gray-500">
            {extra}
            {otherSheet && <span>{to(`months.${MONTH_KEYS[month]}`)} ·</span>}
            <span dir="ltr" className="tabular-nums">{e.start}–{e.end}</span>
            {e.holiday && <span>· {to('holidayBadge')}</span>}
            {!e.otMinutes && <span>· {to('firstHoursNote')}</span>}
          </span>
        </span>
        <span dir="ltr" className={`shrink-0 text-base font-extrabold tabular-nums ${e.otMinutes ? 'text-gray-900' : 'text-gray-400'}`}>{hhmm(e.otMinutes)}</span>
      </div>
    );
  };
  const rowClass = (id: string) => (leaving.has(id) ? 'row-out' : 'row-in');
  const btn = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 h-10 text-sm font-bold transition active:scale-[0.97] cursor-pointer disabled:opacity-50';

  const card = 'bg-white rounded-2xl border border-gray-200 shadow-sm';

  return (
    <div>
      {/* Hello, which sheet (tap to change), and when it closes */}
      <HelloHeader
        title={firstName ? to('hello', { name: firstName }) : t('title')}
        periods={periods}
        value={period}
        onChange={goTo}
        labelOf={label}
        currentPeriodId={currentPeriod}
        today={today}
      />

      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm font-semibold">{error}</p>}

      <div key={period} className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 items-start mb-8">
        {/* ---- Waiting for you (phones: first) ---- */}
        <div className="flex flex-col gap-3 min-w-0 order-1">
          <h2 className="hidden lg:block px-1 text-sm font-bold text-gray-500">{to('toDo')}</h2>

          {!team.length ? (
            <Empty icon={ICON.people} title={t('noTeam')} text={t('noTeamText')} />
          ) : !waiting.length ? (
            <Empty icon={ICON.done} title={t('allDone')} text={t('allDoneText')} good />
          ) : (
            <>
              {/* How much is waiting, and approve it all at once */}
              <section className="home-in rounded-2xl bg-[#991525] text-white p-4" style={queue(1)}>
                <h2 className="flex items-center gap-2 font-extrabold">
                  <span className="dot-ping w-2.5 h-2.5 rounded-full bg-[#fdf301] shrink-0" aria-hidden="true" />
                  {ta('waitingEntries', { n: shownWaiting })}
                </h2>
                <p className="mt-0.5 text-sm text-white/85">{t('fromPeople', { n: groups.length })}</p>
                {waiting.length > 1 && (
                  <button
                    type="button"
                    onClick={() => decide(waiting.map((e) => e.id), 'Approved')}
                    className="shine mt-3 w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#fdf301] text-[#4f0a13] text-base font-extrabold hover:brightness-95 transition active:scale-[0.98] cursor-pointer"
                  >
                    <Icon d={ICON.check} className="w-5 h-5" width={2.6} />
                    {t('approveAll', { n: waiting.length })}
                  </button>
                )}
              </section>

              {/* One card per person */}
              {groups.map(({ m, list }, gi) => (
                <section key={m.id} className={`home-in ${card} overflow-hidden`} style={queue(gi + 2)}>
                  <header className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
                    <Avatar src={m.avatarUrl} name={m.name} className="w-10 h-10 text-xs shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-gray-900 truncate">{m.name}</p>
                      <p className="text-xs text-gray-500 truncate">{[tag(m), m.designation, ta('entriesShort', { n: list.length })].filter(Boolean).join(' · ')}</p>
                    </div>
                    <span dir="ltr" className="shrink-0 font-extrabold tabular-nums text-gray-900">{hhmm(list.reduce((n, e) => n + e.otMinutes, 0))}</span>
                    {list.length > 1 && (
                      <button type="button" onClick={() => decide(list.map((e) => e.id), 'Approved')} className={`${btn} shrink-0 border border-green-200 bg-green-50 text-green-800 hover:bg-green-100`}>
                        <Icon d={ICON.check} className="w-4 h-4" width={2.6} />
                        {t('all')}
                      </button>
                    )}
                  </header>
                  <ul className="divide-y divide-gray-100">
                    {(opened.has(m.id) ? list : list.slice(0, PER_PERSON)).map((e, i) => (
                      <li key={e.id} className={`${rowClass(e.id)} px-4 py-3`} style={queue(i)}>
                        {row(e)}
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          <button type="button" onClick={() => decide([e.id], 'Rejected')} className={`${btn} text-gray-600 border-[1.5px] border-gray-200 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200`}>
                            <Icon d={ICON.back} className="w-4 h-4 rtl:-scale-x-100" />
                            {t('sendBack')}
                          </button>
                          <button type="button" onClick={() => decide([e.id], 'Approved')} className={`${btn} bg-green-700 text-white hover:bg-green-800 shadow-sm`}>
                            <Icon d={ICON.check} className="w-4.5 h-4.5" width={2.6} />
                            {t('approve')}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {list.length > PER_PERSON && (
                    <button type="button" onClick={() => toggle(m.id)} className="w-full border-t border-gray-100 px-4 py-2.5 text-sm font-bold text-[#991525] hover:bg-gray-50 cursor-pointer">
                      {opened.has(m.id) ? t('showLess') : t('showAllN', { n: list.length })}
                    </button>
                  )}
                </section>
              ))}
            </>
          )}
        </div>

        {/* ---- Summary (phones: after what is waiting) ---- */}
        <div className="contents lg:flex lg:flex-col lg:gap-3 min-w-0 lg:order-2">
          <h2 className="hidden lg:block px-1 text-sm font-bold text-gray-500">{to('summary')}</h2>

          {/* Approved this sheet month, all staff together */}
          <section className={`home-in order-2 mt-3 lg:mt-0 ${card} p-4`} style={queue(0)}>
            <p className="text-sm font-bold text-gray-500">{t('approvedThisSheet')}</p>
            <p className="text-4xl font-extrabold text-gray-900 leading-tight"><Duration minutes={shownTotal} unitClass="text-base text-gray-500 mx-1" /></p>
            <p className="text-sm text-gray-500">
              {to('workingShort')} <span dir="ltr" className="font-bold tabular-nums">{hhmm(shownWorking)}</span>
              {' · '}
              {to('holidayBadge')} <span dir="ltr" className="font-bold tabular-nums">{hhmm(shownHoliday)}</span>
            </p>
            {/* Approved and still waiting (this sheet month) */}
            {working + holiday + waitingMinutes > 0 && (
              <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                <div className="grow-x h-full flex">
                  <span className="h-full bg-green-600" style={{ width: `${(100 * (working + holiday)) / (working + holiday + waitingMinutes)}%` }} />
                  <span className="h-full bg-amber-400" style={{ width: `${(100 * waitingMinutes) / (working + holiday + waitingMinutes)}%` }} />
                </div>
              </div>
            )}
          </section>

          <div className="order-3 flex flex-col gap-3 mt-3 lg:mt-0">
            {/* What you've checked this sheet month (can be moved back to waiting) */}
            {checked.length > 0 && (
              <section className={`home-in ${card} overflow-hidden`} style={queue(3)}>
                <h2 className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 font-bold text-gray-900">
                  <span className="w-2.5 h-2.5 rounded-full bg-green-600 shrink-0" aria-hidden="true" />
                  <span className="flex-1 min-w-0">{t('tabChecked')}</span>
                  <span className="shrink-0 text-sm text-gray-500 tabular-nums">{checked.length}</span>
                </h2>
                <ul className="divide-y divide-gray-100">
                  {(allChecked ? checked : checked.slice(0, CHECKED_SHOWN)).map((e, i) => {
                    const m = person.get(e.userId);
                    const ok = e.status === 'Approved';
                    return (
                      <li key={e.id} className={`${rowClass(e.id)} px-4 py-3`} style={queue(i)}>
                        {row(
                          e,
                          <>
                            <span className="text-gray-700">{m?.name?.split(/\s+/)[0]}</span>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${ok ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'}`}>
                              <Icon d={ok ? ICON.check : ICON.back} className="w-3 h-3 rtl:-scale-x-100" width={3} />
                              {ok ? t('approved') : t('sentBack')}
                            </span>
                          </>,
                        )}
                        <button type="button" onClick={() => decide([e.id], 'Pending', false)} className="mt-1.5 ms-16 text-xs font-bold text-[#991525] hover:underline cursor-pointer">
                          {t('reopen')}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {checked.length > CHECKED_SHOWN && (
                  <button type="button" onClick={() => setAllChecked((v) => !v)} className="w-full border-t border-gray-100 px-4 py-2.5 text-sm font-bold text-[#991525] hover:bg-gray-50 cursor-pointer">
                    {allChecked ? t('showLess') : t('showAllN', { n: checked.length })}
                  </button>
                )}
              </section>
            )}

            {/* My staff: waiting and approved this sheet month */}
            {team.length > 0 && (
              <section className={`home-in ${card} overflow-hidden`} style={queue(4)}>
                <h2 className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 font-bold text-gray-900">
                  <Icon d={ICON.people} className="w-4.5 h-4.5 text-gray-500" />
                  <span className="flex-1 min-w-0">{t('tabStaff')}</span>
                  <span className="shrink-0 text-sm text-gray-500 tabular-nums">{team.length}</span>
                </h2>
                <ul className="divide-y divide-gray-100">
                  {team.map((r, i) => (
                    <li key={r.id} className="row-in flex items-center gap-3 px-4 py-3" style={queue(i)}>
                      <Avatar src={r.avatarUrl} name={r.name} className="w-9 h-9 text-xs shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-gray-900 truncate">{r.name || ta('noDetails')}{tag(r) && <span className="ms-1.5 text-xs font-semibold text-gray-500">{tag(r)}</span>}</p>
                        <p className="text-xs text-gray-500 truncate">
                          {r.waiting > 0 ? <span className="font-semibold text-amber-700">{ta('waitingEntries', { n: r.waiting })}</span> : r.designation}
                        </p>
                      </div>
                      <span dir="ltr" className={`shrink-0 font-extrabold tabular-nums ${r.approvedWorking + r.approvedHoliday ? 'text-green-700' : 'text-gray-400'}`}>
                        {hhmm(r.approvedWorking + r.approvedHoliday)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* "Approved · Undo" (above the phones' bottom bar) */}
      {undo && (
        <div className="print:hidden fixed inset-x-0 z-50 px-4 flex justify-center bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 pointer-events-none">
          <div role="status" className="pointer-events-auto w-full max-w-sm overflow-hidden rounded-2xl bg-gray-900 text-white shadow-xl animate-[sheet-up_.2s_ease-out]">
            <div className="flex items-center justify-between gap-3 ps-3 pe-2 py-2">
              <span className="flex items-center gap-2.5 min-w-0">
                <span className={`pop shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${undo.decision === 'Approved' ? 'bg-green-500' : 'bg-gray-600'}`} aria-hidden="true">
                  <Icon d={undo.decision === 'Approved' ? ICON.check : ICON.back} className="w-4 h-4 rtl:-scale-x-100" width={3} />
                </span>
                <span className="text-sm font-semibold truncate">
                  {undo.decision === 'Approved' ? t('doneApproved', { n: undo.ids.length }) : t('doneSentBack', { n: undo.ids.length })}
                </span>
              </span>
              <button type="button" onClick={() => decide(undo.ids, 'Pending', false)} className="px-3 py-2 rounded-xl text-sm font-extrabold text-amber-300 hover:bg-white/10 cursor-pointer">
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

function Empty({ icon, title, text, good = false }: { icon: string; title: string; text: string; good?: boolean }) {
  return (
    <div className="home-in bg-white rounded-2xl border border-gray-200 shadow-sm px-6 py-10 text-center" style={queue(1)}>
      <span className={`pop mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${good ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`} aria-hidden="true">
        <Icon d={icon} className="w-7 h-7" />
      </span>
      <h2 className="mt-4 text-base font-bold text-gray-900">{title}</h2>
      <p className="mt-1 text-sm text-gray-500 max-w-sm mx-auto">{text}</p>
    </div>
  );
}
