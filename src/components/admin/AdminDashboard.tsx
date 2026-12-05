"use client";

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/Avatar';
import { DAY_KEYS, MONTH_KEYS, formatDuration, getPeriodRange, parseDateOnly } from '@/lib/ot';
import { markSheetOpenedFromApp } from '@/lib/sheetNav';
import { AdminSubnav, Face, panel, selectCls, type StaffRow } from '@/components/admin/shared';

export type TotalRow = {
  id: string;
  name: string;
  designation: string;
  avatarUrl: string | null;
  /** Approved overtime, in minutes. */
  approvedWorking: number;
  approvedHoliday: number;
  /** Entries still waiting for the LT. */
  waiting: number;
  /** Their LT (null: none chosen). */
  ltId: string | null;
};

type Holiday = { date: string; name: string };

/** "28/11/2026" from an ISO date or timestamp. */
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** "12:30", or "0:00" for nothing. */
const hm0 = (minutes: number) => formatDuration(minutes) || '0:00';
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

function shiftPeriod(id: string, by: number) {
  const [y, m] = id.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Colour keys: maroon = working days, yellow = holidays, amber = waiting. */
const KEY_DOT = {
  working: 'bg-[#991525]',
  holiday: 'bg-[#fdf301] ring-1 ring-[#b8ad00]',
  waiting: 'bg-amber-500',
} as const;
const Dot = ({ k }: { k: keyof typeof KEY_DOT }) => <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${KEY_DOT[k]}`} aria-hidden="true" />;

/** A time; 0:00 faded. */
const Time = ({ m, className = '' }: { m: number; className?: string }) => (
  <span className={`tabular-nums ${m ? 'text-gray-900' : 'text-gray-400'} ${className}`} dir="ltr">
    {hm0(m)}
  </span>
);

export function AdminDashboard({
  locale,
  ltReady,
  staff,
  totals,
  period,
  currentPeriod,
  holidays,
  today,
}: {
  locale: string;
  /** False until the "profile LT" database update has been run. */
  ltReady: boolean;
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
  const { year, month, prevYear, prevMonth, start, end } = getPeriodRange(period);
  const prev = to(`months.${MONTH_KEYS[prevMonth]}`);
  const cur = to(`months.${MONTH_KEYS[month]}`);
  const periodLabel =
    locale === 'dv'
      ? `${prev}${prevYear !== year ? ` ${prevYear}` : ''} 16 – ${cur} 15، ${year}`
      : `16 ${prev}${prevYear !== year ? ` ${prevYear}` : ''} – 15 ${cur} ${year}`;
  const href = (per = period) => `/${locale}/admin${per !== currentPeriod ? `?period=${per}` : ''}`;

  // How far into the sheet today is.
  const totalDays = daysBetween(start, end) + 1;
  const dayNo = today < start ? 0 : today > end ? totalDays : daysBetween(start, today) + 1;
  const progressText =
    today < start ? t('notStarted') : today > end ? t('closed') : `${t('dayOf', { d: dayNo, n: totalDays })} · ${t('daysLeft', { n: totalDays - dayNo })}`;

  const sumOf = (k: 'approvedWorking' | 'approvedHoliday' | 'waiting') => totals.reduce((a, r) => a + r[k], 0);
  const working = sumOf('approvedWorking');
  const holiday = sumOf('approvedHoliday');
  const waitingAll = sumOf('waiting');
  const waitingPeople = totals.filter((r) => r.waiting > 0).length;
  const lts = staff.filter((s) => s.role === 'lt');
  const nextHoliday = holidays.find((h) => h.date >= today);
  const nextIn = nextHoliday ? daysBetween(today, nextHoliday.date) : 0;
  const approvedSub = (minutes: number) => (minutes || !waitingAll ? t('approvedOnly') : t('awaitingLt'));

  const arrow = (dir: -1 | 1) => (
    <Link
      href={href(shiftPeriod(period, dir))}
      replace
      scroll={false}
      aria-label={dir < 0 ? t('prevMonth') : t('nextMonth')}
      className="w-10 self-stretch shrink-0 flex items-center justify-center text-gray-400 hover:text-gray-900 hover:bg-gray-50"
    >
      <svg className="w-4.5 h-4.5 rtl:-scale-x-100" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d={dir < 0 ? 'M15 19l-7-7 7-7' : 'M9 5l7 7-7 7'} />
      </svg>
    </Link>
  );

  /** One headline number, with its colour-coded icon. */
  const stat = (n: number, icon: string, tile: string, label: string, value: React.ReactNode, sub: React.ReactNode, target?: string) => {
    const body = (
      <>
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-semibold text-gray-500 leading-snug">{label}</p>
          <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${tile}`} aria-hidden="true">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={icon} /></svg>
          </span>
        </div>
        <p className="mt-2 text-3xl leading-none font-bold tracking-tight" style={{ textAlign: 'start' }}>{value}</p>
        <p className="mt-2.5 text-xs text-gray-500 truncate">{sub}</p>
      </>
    );
    const cls = `${panel} rise rise-${n} block p-4 sm:p-5 min-w-0`;
    return target ? (
      <Link href={target} className={`${cls} hover:border-gray-300 hover:shadow-md transition-shadow`}>{body}</Link>
    ) : (
      <div className={cls}>{body}</div>
    );
  };
  const ICON = {
    clock: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
    sun: 'M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z',
    hourglass: 'M12 6v6l4 2M6 3h12M6 21h12M7 3c0 4 5 5 5 9s-5 5-5 9m10-18c0 4-5 5-5 9s5 5 5 9',
    calendar: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  };

  return (
    <div className="space-y-6">
      <AdminSubnav locale={locale} />

      {/* Title, and which sheet */}
      <div className="rise flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-900">{t('heading')}</h1>
        </div>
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
      </div>

      {/* Headline numbers: maroon = working days, yellow = holidays, amber = waiting */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {stat(1, ICON.clock, 'bg-[#991525]/10 text-[#991525]', t('kpiWorking'), <Time m={working} />, approvedSub(working))}
        {stat(2, ICON.sun, 'bg-[#fdf301]/40 text-[#7a6f00]', t('kpiHoliday'), <Time m={holiday} />, approvedSub(holiday))}
        {stat(
          3,
          ICON.hourglass,
          'bg-amber-100 text-amber-700',
          t('kpiWaiting'),
          <span className={`tabular-nums ${waitingPeople ? 'text-amber-600' : 'text-gray-400'}`}>{waitingPeople}</span>,
          waitingPeople ? t('waitingEntries', { n: waitingAll }) : t('nothingWaiting'),
        )}
        {stat(
          4,
          ICON.calendar,
          'bg-gray-100 text-gray-600',
          t('kpiNextHoliday'),
          <span className={`tabular-nums ${nextHoliday ? 'text-gray-900' : 'text-gray-400'}`} dir="ltr">{nextHoliday ? dmy(nextHoliday.date).slice(0, 5) : '–'}</span>,
          nextHoliday
            ? `${nextIn === 0 ? to('today') : t('inDays', { n: nextIn })} · ${nextHoliday.name || to(`days.${DAY_KEYS[parseDateOnly(nextHoliday.date).weekday]}`)}`
            : t('noneSet'),
          `/${locale}/settings#holidays`,
        )}
      </div>

      <div className="rise rise-5">
        <TotalsTab totals={totals} period={period} locale={locale} lts={lts} ltReady={ltReady} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Everyone's overtime for the chosen sheet

type SortKey = 'working' | 'holiday' | 'waiting' | 'name';
/** Which people the table shows: everyone, one LT's team, or those without an LT. */
type LtFilter = 'all' | 'none' | string;

function TotalsTab({
  totals,
  period,
  locale,
  lts,
  ltReady,
}: {
  totals: TotalRow[];
  period: string;
  locale: string;
  lts: StaffRow[];
  ltReady: boolean;
}) {
  const t = useTranslations('Admin');
  const router = useRouter();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'working', desc: true });
  const [ltFilter, setLtFilter] = useState<LtFilter>('all');
  const ltOf = (r: TotalRow) => (r.ltId && lts.some((l) => l.id === r.ltId) ? r.ltId : null);
  const ltName = (id: string | null) => {
    const lt = id ? lts.find((l) => l.id === id) : undefined;
    return lt ? lt.name || lt.email : t('noLt');
  };

  const rows = useMemo(() => {
    const val = (r: TotalRow): number | string =>
      ({ working: r.approvedWorking, holiday: r.approvedHoliday, waiting: r.waiting, name: r.name })[sort.key];
    return totals
      .filter((r) => ltFilter === 'all' || (ltFilter === 'none' ? !ltOf(r) : ltOf(r) === ltFilter))
      .sort((a, b) => {
        const x = val(a);
        const y = val(b);
        const c = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
        return (sort.desc ? -c : c) || a.name.localeCompare(b.name);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totals, sort, ltFilter, lts]);

  // Who's waiting, per LT: tells the office which LT to ask.
  const waitingByLt = useMemo(() => {
    const groups = new Map<string, { key: string; people: number; entries: number }>();
    for (const r of totals) {
      if (!r.waiting) continue;
      const key = ltOf(r) ?? 'none';
      const g = groups.get(key) ?? { key, people: 0, entries: 0 };
      g.people++;
      g.entries += r.waiting;
      groups.set(key, g);
    }
    // No LT first (nobody can approve those), then the busiest LTs.
    return [...groups.values()].sort((a, b) => Number(b.key === 'none') - Number(a.key === 'none') || b.entries - a.entries);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totals, lts]);
  const stuck = ltReady ? waitingByLt.find((g) => g.key === 'none') : undefined;

  const sum = rows.reduce(
    (a, r) => ({ working: a.working + r.approvedWorking, holiday: a.holiday + r.approvedHoliday, waiting: a.waiting + r.waiting }),
    { working: 0, holiday: 0, waiting: 0 },
  );

  const exportCsv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ['Name', 'Designation', 'Supervisor', 'Working days OT (h:mm)', 'Holidays OT (h:mm)', 'Entries waiting for approval'],
      ...rows.map((r) => [r.name, r.designation, ltOf(r) ? ltName(r.ltId) : '', hm0(r.approvedWorking), hm0(r.approvedHoliday), r.waiting]),
    ];
    const blob = new Blob(['﻿' + lines.map((l) => l.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ot-totals-${period}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const sheetHref = (r: TotalRow) => `/${locale}/sheet?period=${period}&user=${r.id}`;
  const openSheet = (r: TotalRow) => {
    markSheetOpenedFromApp();
    router.push(sheetHref(r));
  };
  const chevron = (
    <svg className="w-4 h-4 rtl:-scale-x-100" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 5l7 7-7 7" />
    </svg>
  );
  const sub = (r: TotalRow) =>
    [r.designation, ltFilter === 'all' && ltOf(r) ? `${t('colLt')}: ${ltName(ltOf(r))}` : ''].filter(Boolean).join(' · ');
  const waitingText = (n: number) =>
    n > 0 ? (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 whitespace-nowrap">
        <Dot k="waiting" />
        {t('entriesShort', { n })}
      </span>
    ) : (
      <span className="text-gray-400">–</span>
    );

  const head = (key: SortKey, label: string, align: 'text-start' | 'text-end' = 'text-end', width = '') => {
    const on = sort.key === key;
    return (
      <th
        className={`px-4 py-2.5 text-xs font-semibold text-gray-500 whitespace-nowrap ${align} ${width}`}
        aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : undefined}
      >
        <button
          type="button"
          onClick={() => setSort({ key, desc: on ? !sort.desc : key !== 'name' })}
          className={`inline-flex items-center gap-1 cursor-pointer hover:text-gray-900 ${on ? 'text-gray-900' : ''}`}
        >
          {label}
          <span className={`text-[9px] ${on ? 'text-gray-900' : 'invisible'}`}>{sort.desc ? '▼' : '▲'}</span>
        </button>
      </th>
    );
  };

  /** A clickable LT group (who to ask about waiting entries). */
  const chip = (g: { key: string; entries: number }) => {
    const lt = lts.find((l) => l.id === g.key);
    const on = ltFilter === g.key;
    return (
      <button
        key={g.key}
        type="button"
        onClick={() => {
          setLtFilter(on ? 'all' : g.key);
          setSort({ key: 'waiting', desc: true });
        }}
        aria-pressed={on}
        className={`inline-flex items-center gap-2 rounded-full border ps-1 pe-2.5 py-1 text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
          on ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
        }`}
      >
        {lt ? (
          <Face s={lt} size="w-6 h-6 text-[9px]" />
        ) : (
          <span className="w-6 h-6 rounded-full bg-red-100 text-red-700 flex items-center justify-center text-xs font-extrabold" aria-hidden="true">!</span>
        )}
        <span className={!lt && !on ? 'text-red-700' : ''}>{lt ? lt.name || lt.email : t('noLt')}</span>
        <span className={`tabular-nums text-xs font-bold ${on ? 'text-white/70' : 'text-amber-700'}`}>{g.entries}</span>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Waiting entries nobody can approve */}
      {stuck && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span className="mt-0.5 w-6 h-6 shrink-0 rounded-full bg-red-600 text-white flex items-center justify-center text-sm font-extrabold" aria-hidden="true">!</span>
            <p className="text-sm text-red-700">
              <span className="font-bold">{t('noLtAlert', { n: stuck.people })}</span>{' '}
              <span className="opacity-80">({t('waitingEntries', { n: stuck.entries })})</span>
            </p>
          </div>
          <Link
            href={`/${locale}/admin/lts`}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-700 text-white px-3.5 py-2 text-sm font-bold hover:bg-red-800"
          >
            {t('assignLts')}
            {chevron}
          </Link>
        </div>
      )}

      {/* Filters, who is waiting with which LT, export */}
      <div className="flex flex-wrap items-center gap-2">
        {ltReady && lts.length > 0 && (
          <select
            value={ltFilter}
            onChange={(e) => setLtFilter(e.target.value)}
            aria-label={t('colLt')}
            className={`${selectCls} flex-1 sm:flex-none sm:w-auto sm:max-w-56 rounded-xl py-2 font-semibold`}
          >
            <option value="all">{t('allLts')}</option>
            {lts.map((l) => (
              <option key={l.id} value={l.id}>{l.name || l.email}</option>
            ))}
            <option value="none">{t('noLt')}</option>
          </select>
        )}
        {ltReady && waitingByLt.some((g) => g.key !== 'none') && (
          <div className="flex items-center gap-2 min-w-0 max-w-full overflow-x-auto py-0.5">
            <span className="text-xs font-semibold text-gray-500 whitespace-nowrap">{t('waitingWith')}</span>
            {waitingByLt.map(chip)}
          </div>
        )}
        {rows.length > 0 && (
          <button
            type="button"
            onClick={exportCsv}
            aria-label={t('exportCsv')}
            className="ms-auto inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 shadow-sm hover:border-gray-300 hover:text-gray-900 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" />
            </svg>
            <span className="hidden sm:inline">{t('exportCsv')}</span>
          </button>
        )}
      </div>

      {!rows.length ? (
        <p className={`${panel} p-10 text-center text-gray-500`}>{ltFilter === 'all' ? t('noEntries') : t('noEntriesLt')}</p>
      ) : (
        <>
          {/* Phones: tap a person for their sheet */}
          <ul className={`${panel} md:hidden divide-y divide-gray-100 overflow-hidden`}>
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={sheetHref(r)} onClick={markSheetOpenedFromApp} className="flex items-center gap-3 px-4 py-3 active:bg-gray-50">
                  <Avatar src={r.avatarUrl} name={r.name} className="w-9 h-9 text-xs shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-gray-900 truncate">{r.name}</p>
                    {r.waiting > 0 ? (
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                        <Dot k="waiting" />
                        {t('waitingEntries', { n: r.waiting })}
                      </p>
                    ) : (
                      r.designation && <p className="text-xs text-gray-500 truncate">{r.designation}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-end text-sm leading-6">
                    <p className="flex items-center justify-end gap-1.5"><Dot k="working" /><Time m={r.approvedWorking} className="font-semibold" /></p>
                    <p className="flex items-center justify-end gap-1.5"><Dot k="holiday" /><Time m={r.approvedHoliday} className="font-semibold" /></p>
                  </div>
                  <span className="shrink-0 text-gray-400">{chevron}</span>
                </Link>
              </li>
            ))}
            <li className="flex items-center gap-3 px-4 py-3 bg-gray-50">
              <p className="flex-1 font-bold text-gray-900">{t('total')}</p>
              <div className="shrink-0 text-end text-sm leading-6 pe-7">
                <p className="flex items-center justify-end gap-1.5"><Dot k="working" /><Time m={sum.working} className="font-bold" /></p>
                <p className="flex items-center justify-end gap-1.5"><Dot k="holiday" /><Time m={sum.holiday} className="font-bold" /></p>
              </div>
            </li>
          </ul>

          {/* Tablets and computers: click a row for that person's sheet */}
          <div className={`${panel} hidden md:block overflow-hidden`}>
            <table className="w-full table-fixed">
              <thead className="border-b border-gray-200 bg-gray-50/60">
                <tr>
                  {head('name', t('colName'), 'text-start')}
                  {head('working', t('colWorking'), 'text-end', 'w-36')}
                  {head('holiday', t('colHoliday'), 'text-end', 'w-36')}
                  {head('waiting', t('colWaiting'), 'text-end', 'w-44')}
                  <th className="w-12"><span className="sr-only">{t('viewSheet')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r) => (
                  <tr key={r.id} onClick={() => openSheet(r)} className="group cursor-pointer hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={r.avatarUrl} name={r.name} className="w-9 h-9 text-xs shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-900 truncate group-hover:text-[#991525]">{r.name}</p>
                          {sub(r) && <p className="text-xs text-gray-500 truncate">{sub(r)}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-end text-[15px] font-semibold"><Time m={r.approvedWorking} /></td>
                    <td className="px-4 py-3 text-end text-[15px] font-semibold"><Time m={r.approvedHoliday} /></td>
                    <td className="px-4 py-3 text-end">{waitingText(r.waiting)}</td>
                    <td className="pe-4 py-3 text-end">
                      <Link
                        href={sheetHref(r)}
                        onClick={(e) => {
                          e.stopPropagation();
                          markSheetOpenedFromApp();
                        }}
                        aria-label={`${t('viewSheet')}: ${r.name}`}
                        title={t('viewSheet')}
                        className="inline-flex w-8 h-8 items-center justify-center rounded-lg text-gray-400 group-hover:text-[#991525] hover:bg-[#991525]/10"
                      >
                        {chevron}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-gray-200 bg-gray-50/60">
                <tr>
                  <td className="px-4 py-3 font-bold text-gray-900">{t('total')}</td>
                  <td className="px-4 py-3 text-end text-[15px] font-bold"><Time m={sum.working} /></td>
                  <td className="px-4 py-3 text-end text-[15px] font-bold"><Time m={sum.holiday} /></td>
                  <td className="px-4 py-3 text-end">{waitingText(sum.waiting)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-gray-500">{t('hmNote')}</p>
        </>
      )}
    </div>
  );
}
