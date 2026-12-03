"use client";

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/Avatar';
import { DateField } from '@/components/DateTimeFields';
import { DAY_KEYS, MONTH_KEYS, formatDuration, getPeriodRange, parseDateOnly } from '@/lib/ot';
import type { Role } from '@/lib/roles';
import { addHoliday, removeHoliday, setRole } from '@/app/[locale]/(app)/admin/actions';

export type StaffRow = {
  id: string;
  email: string;
  name: string;
  designation: string;
  avatarUrl: string | null;
  joined: string;
  lastSignIn: string | null;
  slips: number;
  role: Role;
  blocked: boolean;
};

export type TotalRow = {
  id: string;
  name: string;
  designation: string;
  avatarUrl: string | null;
  approvedWorking: number;
  approvedHoliday: number;
  pending: number;
  entries: number;
};

type Tab = 'staff' | 'totals' | 'holidays';
type Holiday = { date: string; name: string };

const panel = 'bg-white rounded-2xl border border-gray-200 shadow-sm';
const th = 'px-4 py-3 text-xs font-bold uppercase tracking-wide text-gray-500 whitespace-nowrap';
const inputCls =
  'block w-full border border-gray-300 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#991525]/25 focus:border-[#991525]';

/** "28/11/2026" from an ISO date or timestamp. */
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** "12:30" for tables, a dash for nothing. */
const hm = (minutes: number) => formatDuration(minutes) || '–';
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

function shiftPeriod(id: string, by: number) {
  const [y, m] = id.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function AdminClient({
  locale,
  tab,
  myId,
  staff,
  totals,
  period,
  currentPeriod,
  holidays,
  today,
}: {
  locale: string;
  tab: Tab;
  myId: string;
  staff: StaffRow[];
  totals: TotalRow[];
  period: string;
  currentPeriod: string;
  holidays: Holiday[];
  today: string;
}) {
  const t = useTranslations('Admin');
  const to = useTranslations('Overtime');

  // Sheet period label, e.g. "16 Nov – 15 Dec 2026".
  const { year, month, prevYear, prevMonth } = getPeriodRange(period);
  const prev = to(`months.${MONTH_KEYS[prevMonth]}`);
  const cur = to(`months.${MONTH_KEYS[month]}`);
  const periodLabel =
    locale === 'dv'
      ? `${prev}${prevYear !== year ? ` ${prevYear}` : ''} 16 – ${cur} 15، ${year}`
      : `16 ${prev}${prevYear !== year ? ` ${prevYear}` : ''} – 15 ${cur} ${year}`;
  const href = (next: { tab?: Tab; period?: string }) => {
    const p = new URLSearchParams();
    p.set('tab', next.tab ?? tab);
    const per = next.period ?? period;
    if (per !== currentPeriod) p.set('period', per);
    return `/${locale}/admin?${p.toString()}`;
  };

  const approved = totals.reduce((a, r) => a + r.approvedWorking + r.approvedHoliday, 0);
  const waiting = totals.reduce((a, r) => a + r.pending, 0);
  const active = staff.filter((s) => !s.blocked);
  const lts = staff.filter((s) => s.role === 'lt').length;
  const nextHoliday = holidays.find((h) => h.date >= today);

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'totals', label: t('tabTotals'), count: totals.length },
    { key: 'staff', label: t('tabStaff'), count: active.length },
    { key: 'holidays', label: t('tabHolidays'), count: holidays.filter((h) => h.date >= today).length },
  ];

  const arrow = (dir: -1 | 1) => (
    <Link
      href={href({ period: shiftPeriod(period, dir) })}
      replace
      scroll={false}
      aria-label={dir < 0 ? t('prevMonth') : t('nextMonth')}
      className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-gray-900"
    >
      <svg className="w-5 h-5 rtl:-scale-x-100" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d={dir < 0 ? 'M15 19l-7-7 7-7' : 'M9 5l7 7-7 7'} />
      </svg>
    </Link>
  );

  return (
    <div className="space-y-6">
      {/* Title and sheet period */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-[#991525]">{t('title')}</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900">{t('heading')}</h1>
        </div>
        <div className={`${panel} flex items-center gap-1 p-1 w-full sm:w-auto`}>
          {arrow(-1)}
          <div className="flex-1 sm:min-w-56 text-center px-2">
            <p className="font-extrabold text-gray-900 leading-tight whitespace-nowrap">{periodLabel}</p>
            <p className={`text-xs font-semibold ${period === currentPeriod ? 'text-[#991525]' : 'text-gray-400'}`}>
              {period === currentPeriod ? t('thisSheet') : t('pastSheet')}
            </p>
          </div>
          {arrow(1)}
        </div>
      </div>

      {/* Headline numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Link href={href({ tab: 'totals' })} replace scroll={false} className={`${panel} p-3.5 sm:p-4 hover:border-[#991525]/40 transition-colors`}>
          <p className="text-sm font-semibold text-gray-500">{t('kpiApproved')}</p>
          <p className="mt-1 text-xl sm:text-2xl font-extrabold text-[#991525] tabular-nums">{hm(approved)}</p>
          <p className="text-xs text-gray-500 mt-0.5">{t('people', { n: totals.filter((r) => r.approvedWorking + r.approvedHoliday > 0).length })}</p>
        </Link>
        <Link href={href({ tab: 'totals' })} replace scroll={false} className={`${panel} p-3.5 sm:p-4 hover:border-[#991525]/40 transition-colors`}>
          <p className="text-sm font-semibold text-gray-500">{t('kpiWaiting')}</p>
          <p className="mt-1 text-xl sm:text-2xl font-extrabold text-gray-900 tabular-nums">{hm(waiting)}</p>
          <p className="text-xs text-gray-500 mt-0.5">{t('people', { n: totals.filter((r) => r.pending > 0).length })}</p>
        </Link>
        <Link href={href({ tab: 'staff' })} replace scroll={false} className={`${panel} p-3.5 sm:p-4 hover:border-[#991525]/40 transition-colors`}>
          <p className="text-sm font-semibold text-gray-500">{t('kpiStaff')}</p>
          <p className="mt-1 text-xl sm:text-2xl font-extrabold text-gray-900 tabular-nums">{active.length}</p>
          <p className="text-xs text-gray-500 mt-0.5">{t('ltCount', { n: lts })}</p>
        </Link>
        <Link href={href({ tab: 'holidays' })} replace scroll={false} className={`${panel} p-3.5 sm:p-4 hover:border-[#991525]/40 transition-colors`}>
          <p className="text-sm font-semibold text-gray-500">{t('kpiNextHoliday')}</p>
          {nextHoliday ? (
            <>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-amber-700 tabular-nums" dir="ltr" style={{ textAlign: 'start' }}>{dmy(nextHoliday.date).slice(0, 5)}</p>
              <p className="text-xs text-gray-500 mt-0.5 truncate">{nextHoliday.name || to(`days.${DAY_KEYS[parseDateOnly(nextHoliday.date).weekday]}`)}</p>
            </>
          ) : (
            <>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-gray-300">–</p>
              <p className="text-xs text-gray-500 mt-0.5">{t('noneSet')}</p>
            </>
          )}
        </Link>
      </div>

      {/* Sections */}
      <div className="border-b border-gray-200 flex gap-1 overflow-x-auto">
        {tabs.map((x) => {
          const on = x.key === tab;
          return (
            <Link
              key={x.key}
              href={href({ tab: x.key })}
              replace
              scroll={false}
              aria-current={on ? 'page' : undefined}
              className={`-mb-px flex items-center gap-2 px-4 py-3 border-b-2 font-bold whitespace-nowrap transition-colors ${
                on ? 'border-[#991525] text-[#991525]' : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              {x.label}
              {x.count !== undefined && (
                <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${on ? 'bg-[#991525]/10 text-[#991525]' : 'bg-gray-100 text-gray-500'}`}>{x.count}</span>
              )}
            </Link>
          );
        })}
      </div>

      {tab === 'totals' && <TotalsTab totals={totals} />}
      {tab === 'staff' && <StaffTab staff={staff} myId={myId} />}
      {tab === 'holidays' && <HolidaysTab holidays={holidays} today={today} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Everyone's overtime for the chosen sheet

function TotalsTab({ totals }: { totals: TotalRow[] }) {
  const t = useTranslations('Admin');
  const rows = useMemo(
    () =>
      [...totals].sort(
        (a, b) => b.approvedWorking + b.approvedHoliday - (a.approvedWorking + a.approvedHoliday) || b.pending - a.pending || a.name.localeCompare(b.name),
      ),
    [totals],
  );
  const sum = rows.reduce(
    (a, r) => ({ entries: a.entries + r.entries, working: a.working + r.approvedWorking, holiday: a.holiday + r.approvedHoliday, pending: a.pending + r.pending }),
    { entries: 0, working: 0, holiday: 0, pending: 0 },
  );

  if (!rows.length) return <p className={`${panel} p-8 text-center text-gray-500`}>{t('noEntries')}</p>;

  return (
    <section className="space-y-3">
      <p className="text-sm text-gray-500">{t('approvedNote')}</p>

      {/* Phones */}
      <ul className={`${panel} md:hidden divide-y divide-gray-100`}>
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-3">
            <Avatar src={r.avatarUrl} name={r.name} className="w-9 h-9 text-xs" />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-gray-900 truncate">{r.name}</p>
              <p className="text-xs text-gray-500 truncate">{r.designation || t('entries', { n: r.entries })}</p>
            </div>
            <div className="shrink-0 text-end tabular-nums">
              <p className={`font-extrabold ${r.approvedWorking + r.approvedHoliday ? 'text-[#991525]' : 'text-gray-300'}`}>{hm(r.approvedWorking + r.approvedHoliday)}</p>
              {r.pending > 0 && <p className="text-xs font-semibold text-gray-500">{t('waitingShort')} {hm(r.pending)}</p>}
            </div>
          </li>
        ))}
        <li className="flex items-center justify-between px-4 py-3 bg-gray-50 rounded-b-2xl">
          <span className="font-extrabold text-gray-900">{t('total')}</span>
          <span className="text-end tabular-nums">
            <span className="block font-extrabold text-[#991525]">{hm(sum.working + sum.holiday)}</span>
            {sum.pending > 0 && <span className="block text-xs font-semibold text-gray-500">{t('waitingShort')} {hm(sum.pending)}</span>}
          </span>
        </li>
      </ul>

      {/* Tablets and computers */}
      <div className={`${panel} hidden md:block overflow-hidden`}>
        <table className="w-full">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className={`${th} text-start`}>{t('colName')}</th>
              <th className={`${th} text-end`}>{t('colEntries')}</th>
              <th className={`${th} text-end`}>{t('colWorking')}</th>
              <th className={`${th} text-end`}>{t('colHoliday')}</th>
              <th className={`${th} text-end`}>{t('colApproved')}</th>
              <th className={`${th} text-end`}>{t('colWaiting')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={r.avatarUrl} name={r.name} className="w-8 h-8 text-xs" />
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900 truncate">{r.name}</p>
                      {r.designation && <p className="text-xs text-gray-500 truncate">{r.designation}</p>}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-end tabular-nums text-gray-600">{r.entries}</td>
                <td className="px-4 py-2.5 text-end tabular-nums text-gray-700">{hm(r.approvedWorking)}</td>
                <td className="px-4 py-2.5 text-end tabular-nums text-amber-700">{hm(r.approvedHoliday)}</td>
                <td className={`px-4 py-2.5 text-end tabular-nums font-extrabold ${r.approvedWorking + r.approvedHoliday ? 'text-[#991525]' : 'text-gray-300'}`}>
                  {hm(r.approvedWorking + r.approvedHoliday)}
                </td>
                <td className="px-4 py-2.5 text-end tabular-nums text-gray-500">{hm(r.pending)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-gray-50 border-t border-gray-200 font-extrabold">
            <tr>
              <td className="px-4 py-3 text-gray-900">{t('total')}</td>
              <td className="px-4 py-3 text-end tabular-nums text-gray-600">{sum.entries}</td>
              <td className="px-4 py-3 text-end tabular-nums text-gray-700">{hm(sum.working)}</td>
              <td className="px-4 py-3 text-end tabular-nums text-amber-700">{hm(sum.holiday)}</td>
              <td className="px-4 py-3 text-end tabular-nums text-[#991525]">{hm(sum.working + sum.holiday)}</td>
              <td className="px-4 py-3 text-end tabular-nums text-gray-500">{hm(sum.pending)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-gray-400">{t('hmNote')}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Everyone who has signed up, and their roles

function RoleSwitch({ value, busy, onChange }: { value: Role; busy: boolean; onChange: (r: Role) => void }) {
  const t = useTranslations('Admin');
  const options: { role: Role; label: string; on: string }[] = [
    { role: 'teacher', label: t('roleTeacher'), on: 'bg-white text-gray-900 shadow-sm' },
    { role: 'lt', label: t('roleLt'), on: 'bg-amber-500 text-white shadow-sm' },
    { role: 'admin', label: t('roleAdmin'), on: 'bg-[#991525] text-white shadow-sm' },
  ];
  return (
    <div role="radiogroup" aria-label={t('colRole')} className={`inline-grid grid-cols-3 gap-0.5 p-0.5 rounded-xl bg-gray-100 ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
      {options.map((o) => (
        <button
          key={o.role}
          type="button"
          role="radio"
          aria-checked={value === o.role}
          onClick={() => value !== o.role && onChange(o.role)}
          className={`px-2.5 py-1.5 rounded-[10px] text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
            value === o.role ? o.on : 'text-gray-500 hover:text-gray-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type Filter = 'all' | 'lt' | 'admin' | 'blocked';

function StaffTab({ staff, myId }: { staff: StaffRow[]; myId: string }) {
  const t = useTranslations('Admin');
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const counts = {
    all: staff.filter((s) => !s.blocked).length,
    lt: staff.filter((s) => s.role === 'lt').length,
    admin: staff.filter((s) => s.role === 'admin').length,
    blocked: staff.filter((s) => s.blocked).length,
  };
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff
      .filter((s) => (filter === 'all' ? !s.blocked : filter === 'blocked' ? s.blocked : s.role === filter))
      .filter((s) => !q || `${s.name} ${s.email} ${s.designation}`.toLowerCase().includes(q));
  }, [staff, query, filter]);

  const change = (s: StaffRow, role: Role) => {
    setBusy(s.id);
    setError(null);
    startTransition(async () => {
      const r = await setRole(s.id, role);
      if (!r.ok) setError(r.error === 'lastAdmin' ? t('lastAdmin') : t('saveFailed'));
      router.refresh();
      setBusy(null);
    });
  };

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: t('filterAll') },
    { key: 'lt', label: t('roleLt') },
    { key: 'admin', label: t('roleAdmin') },
    { key: 'blocked', label: t('filterBlocked') },
  ];
  const nameCell = (s: StaffRow) => (
    <div className="min-w-0">
      <p className="font-bold text-gray-900 truncate">
        {s.name || <span className="italic font-semibold text-gray-400">{t('noDetails')}</span>}
        {s.id === myId && <span className="ms-2 rounded-full bg-gray-100 text-gray-600 text-[11px] font-bold px-2 py-0.5 align-middle">{t('you')}</span>}
      </p>
      <p className="text-xs text-gray-500 truncate" dir="ltr" style={{ textAlign: 'start' }}>{s.email}</p>
    </div>
  );

  return (
    <section className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative sm:w-80">
          <svg className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3.5 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
          </svg>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('search')} className={`${inputCls} ps-10 pe-3 py-2.5`} />
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-bold transition-colors cursor-pointer ${
                filter === f.key ? 'bg-[#991525] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {f.label} <span className="opacity-60 tabular-nums">{counts[f.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {filter === 'blocked' && <p className="text-sm text-gray-500">{t('blockedNote')}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm font-semibold">{error}</p>}

      {!shown.length ? (
        <p className={`${panel} p-8 text-center text-gray-500`}>{t('noMatch')}</p>
      ) : (
        <>
          {/* Phones */}
          <ul className={`${panel} md:hidden divide-y divide-gray-100`}>
            {shown.map((s) => (
              <li key={s.id} className="px-4 py-3 space-y-2">
                <div className="flex items-center gap-3">
                  <Avatar src={s.avatarUrl} name={s.name || s.email} className="w-9 h-9 text-xs" />
                  {nameCell(s)}
                </div>
                <div className="flex items-center justify-between gap-2 ps-12">
                  <p className="text-xs text-gray-500 min-w-0 truncate">
                    {s.designation ? `${s.designation} · ` : ''}{t('entries', { n: s.slips })}
                  </p>
                  <RoleSwitch value={s.role} busy={busy === s.id} onChange={(r) => change(s, r)} />
                </div>
              </li>
            ))}
          </ul>

          {/* Tablets and computers */}
          <div className={`${panel} hidden md:block overflow-hidden`}>
            <table className="w-full table-fixed">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className={`${th} text-start w-[34%]`}>{t('colName')}</th>
                  <th className={`${th} text-start`}>{t('colDesignation')}</th>
                  <th className={`${th} text-end w-24`}>{t('colEntries')}</th>
                  <th className={`${th} text-start w-36`}>{t('colLastSignIn')}</th>
                  <th className={`${th} text-start w-56`}>{t('colRole')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shown.map((s) => (
                  <tr key={s.id} className="hover:bg-gray-50">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={s.avatarUrl} name={s.name || s.email} className="w-8 h-8 text-xs" />
                        {nameCell(s)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 truncate">{s.designation || '–'}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums text-gray-600">{s.slips}</td>
                    <td className="px-4 py-2.5 tabular-nums text-gray-500" dir="ltr" style={{ textAlign: 'start' }}>{s.lastSignIn ? dmy(s.lastSignIn) : t('never')}</td>
                    <td className="px-4 py-2.5">
                      <RoleSwitch value={s.role} busy={busy === s.id} onChange={(r) => change(s, r)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// School holidays

function HolidaysTab({ holidays, today }: { holidays: Holiday[]; today: string }) {
  const t = useTranslations('Admin');
  const to = useTranslations('Overtime');
  const router = useRouter();
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error === 'invalid' ? to('invalidDate') : t('saveFailed'));
      else after?.();
      router.refresh();
    });
  };

  const upcoming = holidays.filter((h) => h.date >= today);
  const past = holidays.filter((h) => h.date < today).reverse();

  const row = (h: Holiday, isPast: boolean) => {
    const d = parseDateOnly(h.date);
    const inDays = daysBetween(today, h.date);
    return (
      <li key={h.date} className={`flex items-center gap-4 px-4 py-3 ${isPast ? 'opacity-60' : ''}`}>
        <div className="shrink-0 w-12 text-center rounded-xl py-1 bg-amber-50 text-amber-800">
          <div className="text-lg font-extrabold leading-tight tabular-nums">{d.day}</div>
          <div className="text-[11px] font-semibold leading-tight">{to(`months.${MONTH_KEYS[d.month]}`)}</div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-gray-900 truncate">{h.name || t('holiday')}</p>
          <p className="text-xs text-gray-500">
            {to(`days.${DAY_KEYS[d.weekday]}`)} · <span dir="ltr">{dmy(h.date)}</span>
            {!isPast && <> · <span className="font-semibold text-amber-700">{inDays === 0 ? to('today') : t('inDays', { n: inDays })}</span></>}
          </p>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() => window.confirm(t('removeConfirm')) && run(() => removeHoliday(h.date))}
          aria-label={t('remove')}
          title={t('remove')}
          className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 cursor-pointer"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </li>
    );
  };

  return (
    <section className="space-y-5 max-w-3xl">
      <form
        className={`${panel} p-4`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!date) return setError(to('invalidDate'));
          run(() => addHoliday(date, name), () => {
            setDate('');
            setName('');
          });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="holiday-date" className="block text-sm font-bold text-gray-700 mb-1.5">{t('date')}</label>
            <DateField id="holiday-date" name="date" value={date} pickLabel={to('pickDate')} onChange={setDate} />
          </div>
          <div>
            <label htmlFor="holiday-name" className="block text-sm font-bold text-gray-700 mb-1.5">{t('holidayName')}</label>
            <input
              id="holiday-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('holidayNamePlaceholder')}
              className={`${inputCls} px-4 py-3`}
            />
          </div>
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-[#991525] text-white font-bold px-5 py-3 hover:bg-[#7d111e] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {pending ? t('saving') : t('add')}
          </button>
        </div>
        {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm font-semibold">{error}</p>}
        <p className="mt-3 text-xs text-gray-500">{t('holidayHint')}</p>
      </form>

      <div>
        <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-2">{t('upcoming')}</h2>
        {upcoming.length ? (
          <ul className={`${panel} divide-y divide-gray-100`}>{upcoming.map((h) => row(h, false))}</ul>
        ) : (
          <p className={`${panel} p-6 text-center text-gray-500`}>{t('noHolidays')}</p>
        )}
      </div>
      {past.length > 0 && (
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-2">{t('past')}</h2>
          <ul className={`${panel} divide-y divide-gray-100`}>{past.map((h) => row(h, true))}</ul>
        </div>
      )}
    </section>
  );
}

