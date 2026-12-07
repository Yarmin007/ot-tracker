"use client";

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { setLt, setLtMany } from '@/app/[locale]/(app)/admin/actions';
import { AdminSubnav, AdminTitle, ErrorNote, Face, inputCls, panel, selectCls, useSave, type StaffRow } from '@/components/admin/shared';

/** Which people the list shows: everyone, one LT's team, or those without an LT. */
type Group = 'all' | 'none' | string;

/**
 * Leading teachers (LTs) and who is under each. Pick a group, tick people,
 * and put them all under an LT at once; or change one person's LT in their row.
 */
export function LeadingTeachers({ locale, staff, ltReady }: { locale: string; staff: StaffRow[]; ltReady: boolean }) {
  const t = useTranslations('Admin');
  const { busy, error, save } = useSave();
  const [group, setGroup] = useState<Group>('all');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState('');

  const lts = staff.filter((s) => s.role === 'lt');
  const ltIds = new Set(lts.map((l) => l.id));
  // People who can have an LT: signed-in staff (not the office account).
  const people = staff.filter((s) => !s.blocked && !s.office);
  const ltOf = (s: StaffRow) => (s.ltId && ltIds.has(s.ltId) ? s.ltId : null);
  const label = (s: StaffRow) => s.name || s.email;
  const count = (g: Group) => people.filter((s) => (g === 'all' ? true : g === 'none' ? !ltOf(s) : ltOf(s) === g)).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people
      .filter((s) => (group === 'all' ? true : group === 'none' ? !ltOf(s) : ltOf(s) === group))
      .filter((s) => !q || `${s.name} ${s.email} ${s.designation}`.toLowerCase().includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, group, query]);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allPicked = shown.length > 0 && shown.every((s) => picked.has(s.id));
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(shown.map((s) => s.id)));
  const applyMany = (ltId: string | null) =>
    save('many', async () => {
      const r = await setLtMany([...picked], ltId);
      if (r.ok) {
        setPicked(new Set());
        setTarget('');
      }
      return r;
    });

  const header = (
    <>
      <AdminTitle title={t('ltsTitle')}>
        <Link
          href={`/${locale}/admin/staff`}
          className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-sm font-bold text-gray-700 hover:border-gray-400"
        >
          {t('makeLt')}
          <svg className="w-4 h-4 rtl:-scale-x-100" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 5l7 7-7 7" /></svg>
        </Link>
      </AdminTitle>
      <AdminSubnav locale={locale} />
    </>
  );

  if (!ltReady) {
    return (
      <div className="space-y-5">
        {header}
        <p className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 text-sm font-semibold">{t('ltRunSql')}</p>
      </div>
    );
  }
  if (!lts.length) {
    return (
      <div className="space-y-5">
        {header}
        <p className={`${panel} p-10 text-center text-gray-500`}>{t('noLtsYet')}</p>
      </div>
    );
  }

  /** A group to show: everyone, one LT's team, or no LT. */
  const groupCard = (g: Group, body: React.ReactNode, n: number, warn = false) => {
    const on = group === g;
    return (
      <button
        key={g}
        type="button"
        onClick={() => {
          setGroup(g);
          setPicked(new Set());
        }}
        aria-pressed={on}
        className={`${panel} flex items-center gap-2 sm:gap-3 p-2.5 sm:p-3 text-start min-w-0 max-sm:[&>*:first-child]:hidden transition-colors cursor-pointer ${
          on ? 'ring-2 ring-[#991525] border-transparent' : 'hover:border-gray-300'
        }`}
      >
        {body}
        <span
          className={`shrink-0 min-w-8 text-center rounded-full px-2 py-0.5 text-sm font-extrabold tabular-nums ${
            warn && n ? 'bg-red-50 text-red-700' : on ? 'bg-[#991525] text-white' : 'bg-gray-100 text-gray-700'
          }`}
        >
          {n}
        </span>
      </button>
    );
  };
  const nameBlock = (title: React.ReactNode, sub: React.ReactNode) => (
    <span className="min-w-0 flex-1">
      <span className="block font-bold text-gray-900 truncate">{title}</span>
      <span className="block text-xs text-gray-500 line-clamp-2">{sub}</span>
    </span>
  );

  return (
    <div className="space-y-5">
      {header}

      {/* The groups: everyone, each LT's team, and staff without an LT */}
      <div className="home-in grid gap-2 sm:gap-3 grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" style={{ '--i': 1 } as React.CSSProperties}>
        {groupCard(
          'all',
          <>
            <span className="w-10 h-10 shrink-0 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center" aria-hidden="true">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
            </span>
            {nameBlock(t('everyone'), t('everyoneSub'))}
          </>,
          count('all'),
        )}
        {lts.map((lt) =>
          groupCard(
            lt.id,
            <>
              <Face s={lt} size="w-10 h-10 text-xs" />
              {nameBlock(label(lt), lt.designation || t('roleLt'))}
            </>,
            count(lt.id),
          ),
        )}
        {groupCard(
          'none',
          <>
            <span className="w-10 h-10 shrink-0 rounded-full bg-red-50 text-red-600 flex items-center justify-center font-extrabold" aria-hidden="true">!</span>
            {nameBlock(t('noLt'), t('noLtSub'))}
          </>,
          count('none'),
          true,
        )}
      </div>

      <ErrorNote text={error} />

      <section className={`${panel} overflow-hidden`}>
        {/* Search, or what to do with the ticked people */}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-gray-200 bg-gray-50">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={allPicked} onChange={pickAll} className="w-4.5 h-4.5 accent-[#991525] cursor-pointer" aria-label={t('selectAll')} />
            <span className="text-sm font-bold text-gray-700 whitespace-nowrap">{picked.size ? t('selected', { n: picked.size }) : t('selectAll')}</span>
          </label>
          {picked.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2 ms-auto">
              <select value={target} onChange={(e) => setTarget(e.target.value)} className={`${selectCls} w-56 py-2`} aria-label={t('assignTo')}>
                <option value="">{t('assignTo')}</option>
                {lts.map((l) => <option key={l.id} value={l.id}>{label(l)}</option>)}
              </select>
              <button
                type="button"
                disabled={!target || busy === 'many'}
                onClick={() => applyMany(target)}
                className="rounded-lg bg-[#991525] text-white px-4 py-2 text-sm font-bold hover:bg-[#7d111e] disabled:opacity-50 cursor-pointer"
              >
                {busy === 'many' ? t('saving') : t('assign')}
              </button>
              <button
                type="button"
                disabled={busy === 'many'}
                onClick={() => applyMany(null)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50 cursor-pointer"
              >
                {t('clearLt')}
              </button>
            </div>
          ) : (
            <div className="relative ms-auto w-full sm:w-72">
              <svg className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
              </svg>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('search')} className={`${inputCls} ps-9 pe-3 py-2 text-sm`} />
            </div>
          )}
        </div>

        {shown.length ? (
          <ul className="stagger divide-y divide-gray-100">
            {shown.map((s) => (
              <li
                key={s.id}
                className={`grid grid-cols-[auto_minmax(0,1fr)] md:grid-cols-[auto_minmax(0,1fr)_16rem] items-center gap-x-3 gap-y-2 px-4 py-2.5 ${picked.has(s.id) ? 'bg-[#991525]/[0.04]' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={picked.has(s.id)}
                  onChange={() => toggle(s.id)}
                  className="w-4.5 h-4.5 accent-[#991525] cursor-pointer"
                  aria-label={label(s)}
                />
                <label className="flex items-center gap-3 min-w-0 cursor-pointer" onClick={() => toggle(s.id)}>
                  <Face s={s} size="w-9 h-9 text-xs" />
                  <span className="min-w-0">
                    <span className="block font-bold text-gray-900 truncate">
                      {label(s)}
                      {s.role === 'lt' && <span className="ms-2 rounded-full bg-[#fdf301] text-[#090808] px-1.5 py-0.5 text-[10px] font-extrabold align-middle">{t('roleLt')}</span>}
                    </span>
                    <span className="block text-xs text-gray-500 truncate">{s.designation || '–'}</span>
                  </span>
                </label>
                <select
                  value={ltOf(s) ?? ''}
                  disabled={busy === s.id}
                  onChange={(e) => save(s.id, () => setLt(s.id, e.target.value || null))}
                  aria-label={`${t('colLt')}: ${label(s)}`}
                  className={`${selectCls} col-start-2 md:col-start-auto py-2`}
                >
                  <option value="">{t('noLt')}</option>
                  {lts.filter((l) => l.id !== s.id).map((l) => <option key={l.id} value={l.id}>{label(l)}</option>)}
                </select>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-10 text-center text-gray-500">{group === 'none' ? t('allAssigned') : t('noMatch')}</p>
        )}
      </section>
    </div>
  );
}
