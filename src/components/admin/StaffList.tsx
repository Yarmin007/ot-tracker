"use client";

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { setRole } from '@/app/[locale]/(app)/admin/actions';
import { AdminSubnav, AdminTitle, ErrorNote, Face, inputCls, panel, th, useSave, type Role, type StaffRow } from '@/components/admin/shared';

/** Teacher / LT / Admin switch. */
function RoleSwitch({ value, busy, onChange }: { value: Role; busy: boolean; onChange: (r: Role) => void }) {
  const t = useTranslations('Admin');
  const options: { role: Role; label: string; on: string }[] = [
    { role: 'teacher', label: t('roleTeacher'), on: 'bg-white text-gray-900 shadow-sm' },
    { role: 'lt', label: t('roleLt'), on: 'bg-[#fdf301] text-[#090808] shadow-sm' },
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
          className={`px-3 py-1.5 rounded-[10px] text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${value === o.role ? o.on : 'text-gray-500 hover:text-gray-900'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type Filter = 'all' | 'lt' | 'admin' | 'blocked';

/** Everyone who has signed up, and their role (Teacher, LT, Admin). */
export function StaffList({ locale, staff, myId }: { locale: string; staff: StaffRow[]; myId: string }) {
  const t = useTranslations('Admin');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const { busy, error, save } = useSave();
  const byId = new Map(staff.map((s) => [s.id, s]));

  const match: Record<Filter, (s: StaffRow) => boolean> = {
    all: (s) => !s.blocked,
    lt: (s) => s.role === 'lt',
    admin: (s) => s.role === 'admin',
    blocked: (s) => s.blocked,
  };
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter(match[filter]).filter((s) => !q || `${s.name} ${s.email} ${s.designation}`.toLowerCase().includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, query, filter]);

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: t('filterAll') },
    { key: 'lt', label: t('filterLts') },
    { key: 'admin', label: t('filterAdmins') },
    { key: 'blocked', label: t('filterBlocked') },
  ];

  const ltName = (s: StaffRow) => {
    if (s.office) return null;
    const lt = s.ltId ? byId.get(s.ltId) : undefined;
    return lt ? lt.name || lt.email : <span className="text-gray-400">{t('noLt')}</span>;
  };
  const roleSwitch = (s: StaffRow) => <RoleSwitch value={s.role} busy={busy === s.id} onChange={(r) => save(s.id, () => setRole(s.id, r))} />;
  const person = (s: StaffRow) => (
    <div className="flex items-center gap-3 min-w-0">
      <Face s={s} size="w-9 h-9 text-xs" />
      <div className="min-w-0">
        <p className="font-bold text-gray-900 truncate">
          {s.name || <span className="text-gray-400 font-semibold">{t('noDetails')}</span>}
          {s.id === myId && <span className="ms-2 rounded-full bg-[#991525]/10 text-[#991525] px-2 py-0.5 text-[11px] font-bold align-middle">{t('you')}</span>}
        </p>
        <p className="text-xs text-gray-500 truncate" dir="ltr" style={{ textAlign: 'start' }}>{s.email}</p>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <AdminSubnav locale={locale} />
      <AdminTitle title={t('staffTitle')} note={t('staffNote')} />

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
                filter === f.key ? 'bg-[#991525] text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
              }`}
            >
              {f.label} <span className="opacity-70 tabular-nums">{staff.filter(match[f.key]).length}</span>
            </button>
          ))}
        </div>
      </div>

      {filter === 'blocked' && <p className="text-sm text-gray-500">{t('blockedNote')}</p>}
      <ErrorNote text={error} />

      {!shown.length ? (
        <p className={`${panel} p-10 text-center text-gray-500`}>{t('noMatch')}</p>
      ) : (
        <>
          {/* Phones */}
          <ul className={`${panel} md:hidden divide-y divide-gray-100 overflow-hidden`}>
            {shown.map((s) => (
              <li key={s.id} className="px-4 py-3 space-y-2.5">
                {person(s)}
                <div className="flex items-center justify-between gap-2 ps-12">
                  <p className="min-w-0 text-xs text-gray-500 truncate">{s.designation || '–'}</p>
                  {roleSwitch(s)}
                </div>
              </li>
            ))}
          </ul>

          {/* Tablets and computers */}
          <div className={`${panel} hidden md:block overflow-x-auto`}>
            <table className="w-full table-fixed">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className={`${th} text-start`}>{t('colName')}</th>
                  <th className={`${th} text-start w-[18%]`}>{t('colDesignation')}</th>
                  <th className={`${th} text-start w-[18%] hidden lg:table-cell`}>{t('colLt')}</th>
                  <th className={`${th} text-end w-24`}>{t('colEntries')}</th>
                  <th className={`${th} text-start w-56`}>{t('colRole')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shown.map((s) => (
                  <tr key={s.id} className="hover:bg-gray-50">
                    <td className="px-4 py-2.5">{person(s)}</td>
                    <td className="px-4 py-2.5 text-sm text-gray-600 truncate">{s.designation || '–'}</td>
                    <td className="px-4 py-2.5 text-sm text-gray-600 truncate hidden lg:table-cell">{ltName(s) ?? '–'}</td>
                    <td className="px-4 py-2.5 text-end text-sm tabular-nums text-gray-600">{s.office ? '–' : s.slips}</td>
                    <td className="px-4 py-2.5">{roleSwitch(s)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
