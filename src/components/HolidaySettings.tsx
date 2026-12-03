"use client";

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DateField } from '@/components/DateTimeFields';
import { DAY_KEYS, MONTH_KEYS, isFriday, parseDateOnly } from '@/lib/ot';
import { parseCsv, rowsToHolidays, type ImportedHoliday } from '@/lib/holidayImport';
import { addHoliday, importHolidays, removeHoliday } from '@/app/[locale]/(app)/admin/actions';

type Holiday = { date: string; name: string };

const panel = 'bg-white rounded-2xl border border-gray-200 shadow-sm';
const inputCls =
  'block w-full border border-gray-300 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#991525]/25 focus:border-[#991525]';
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** The sample file offered for download: the layout the upload expects. */
const SAMPLE = '﻿Date,Holiday\r\n01/01/2027,New Year\r\n26/07/2027,Independence Day\r\n';

/**
 * School holidays (admins, in Settings). Every Friday is a holiday anyway;
 * these are the other days. Add one at a time, or upload a CSV / Excel list.
 */
export function HolidaySettings({ holidays, today }: { holidays: Holiday[]; today: string }) {
  const t = useTranslations('Holidays');
  const to = useTranslations('Overtime');
  const router = useRouter();
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ file: string; list: ImportedHoliday[]; skipped: number } | null>(null);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error === 'invalid' ? to('invalidDate') : t('saveFailed'));
      else after?.();
      router.refresh();
    });
  };

  const readFile = async (file: File) => {
    setError(null);
    setNotice(null);
    setPreview(null);
    try {
      let rows: unknown[][];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import('read-excel-file/browser');
        rows = await readSheet(file);
      } else if (/\.(csv|txt|tsv)$/i.test(file.name)) {
        rows = parseCsv(await file.text());
      } else {
        setError(t('wrongFile'));
        return;
      }
      const { holidays: list, skipped } = rowsToHolidays(rows);
      if (!list.length) setError(t('nothingFound'));
      else setPreview({ file: file.name, list, skipped });
    } catch {
      setError(t('unreadable'));
    }
  };

  const downloadSample = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv;charset=utf-8' }));
    a.download = 'holidays-sample.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const dayName = (iso: string) => to(`days.${DAY_KEYS[parseDateOnly(iso).weekday]}`);
  const upcoming = holidays.filter((h) => h.date >= today);
  const past = holidays.filter((h) => h.date < today).reverse();
  const known = new Set(holidays.map((h) => h.date));

  const row = (h: Holiday, isPast: boolean) => {
    const d = parseDateOnly(h.date);
    const inDays = daysBetween(today, h.date);
    return (
      <li key={h.date} className={`flex items-center gap-4 px-4 py-3 ${isPast ? 'opacity-60' : ''}`}>
        <div className="shrink-0 w-12 text-center rounded-xl py-1 bg-[#fdf301]/25 text-gray-900 ring-1 ring-[#d9cf00]/60">
          <div className="text-lg font-extrabold leading-tight tabular-nums">{d.day}</div>
          <div className="text-[11px] font-semibold leading-tight">{to(`months.${MONTH_KEYS[d.month]}`)}</div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-gray-900 truncate">{h.name || t('holiday')}</p>
          <p className="text-xs text-gray-500">
            {dayName(h.date)} · <span dir="ltr">{dmy(h.date)}</span>
            {!isPast && <> · <span className="font-semibold text-[#991525]">{inDays === 0 ? to('today') : t('inDays', { n: inDays })}</span></>}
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
    <section id="holidays" className={`${panel} p-5 sm:p-6 scroll-mt-24`}>
      <h2 className="text-lg font-extrabold text-gray-900">{t('title')}</h2>
      <p className="text-sm text-gray-500 mt-1">{t('fridayNote')}</p>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {/* One at a time */}
        <form
          className="rounded-xl border border-gray-200 p-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!date) return setError(to('invalidDate'));
            run(() => addHoliday(date, name), () => {
              setDate('');
              setName('');
            });
          }}
        >
          <h3 className="font-bold text-gray-900">{t('addOne')}</h3>
          <div>
            <label htmlFor="holiday-date" className="block text-sm font-bold text-gray-700 mb-1.5">{t('date')}</label>
            <DateField id="holiday-date" name="date" value={date} pickLabel={to('pickDate')} onChange={setDate} />
          </div>
          <div>
            <label htmlFor="holiday-name" className="block text-sm font-bold text-gray-700 mb-1.5">{t('name')}</label>
            <input id="holiday-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t('namePlaceholder')} className={`${inputCls} px-4 py-3`} />
          </div>
          {date && isFriday(date) && <p className="text-xs font-semibold text-amber-700">{t('isFriday')}</p>}
          <button type="submit" disabled={pending} className="w-full rounded-xl bg-[#991525] text-white font-bold px-5 py-3 hover:bg-[#7d111e] disabled:opacity-60 cursor-pointer">
            {pending ? t('saving') : t('add')}
          </button>
        </form>

        {/* A whole list from a file */}
        <div className="rounded-xl border-2 border-dashed border-gray-300 p-4 flex flex-col">
          <h3 className="font-bold text-gray-900">{t('uploadTitle')}</h3>
          <p className="text-sm text-gray-500 mt-1">{t('uploadHint')}</p>
          <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 font-mono" dir="ltr">
            Date, Holiday<br />01/01/2027, New Year<br />26/07/2027, Independence Day
          </div>
          <div className="mt-auto pt-4 flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept=".csv,.xlsx,.txt,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              id="holiday-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void readFile(f);
                e.target.value = '';
              }}
            />
            <label
              htmlFor="holiday-file"
              className="inline-flex items-center gap-2 rounded-xl bg-gray-900 text-white px-4 py-2.5 text-sm font-bold hover:bg-gray-800 cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 16V5m0 0l-4 4m4-4l4 4M5 20h14" />
              </svg>
              {t('chooseFile')}
            </label>
            <button type="button" onClick={downloadSample} className="text-sm font-bold text-[#991525] hover:underline cursor-pointer">
              {t('sample')}
            </button>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm font-semibold">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl bg-green-50 border border-green-200 text-green-800 px-4 py-2.5 text-sm font-semibold">{notice}</p>}

      {/* What the file holds, before anything is saved */}
      {preview && (
        <div className="mt-4 rounded-xl border border-[#991525]/30 bg-[#991525]/[0.03] p-4">
          <p className="font-bold text-gray-900">{t('found', { n: preview.list.length, file: preview.file })}</p>
          {preview.skipped > 0 && <p className="text-sm text-gray-500">{t('skipped', { n: preview.skipped })}</p>}
          <ul className="mt-3 max-h-64 overflow-y-auto divide-y divide-gray-100 rounded-lg bg-white border border-gray-200">
            {preview.list.map((h) => (
              <li key={h.date} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="tabular-nums text-gray-500 w-24 shrink-0" dir="ltr">{dmy(h.date)}</span>
                <span className="text-gray-500 w-24 shrink-0 truncate">{dayName(h.date)}</span>
                <span className="font-semibold text-gray-900 truncate flex-1">{h.name || '–'}</span>
                {known.has(h.date) && <span className="shrink-0 text-xs text-gray-400">{t('alreadyListed')}</span>}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(() => importHolidays(preview.list), () => {
                  setNotice(t('imported', { n: preview.list.length }));
                  setPreview(null);
                })
              }
              className="rounded-xl bg-[#991525] text-white font-bold px-5 py-2.5 hover:bg-[#7d111e] disabled:opacity-60 cursor-pointer"
            >
              {pending ? t('saving') : t('addAll', { n: preview.list.length })}
            </button>
            <button type="button" onClick={() => setPreview(null)} className="rounded-xl border border-gray-300 bg-white px-5 py-2.5 font-bold text-gray-700 hover:bg-gray-50 cursor-pointer">
              {t('cancel')}
            </button>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-2 items-start">
        <div>
          <h3 className="text-sm font-bold text-gray-500 mb-2">{t('upcoming')}</h3>
          {upcoming.length ? (
            <ul className="rounded-xl border border-gray-200 divide-y divide-gray-100">{upcoming.map((h) => row(h, false))}</ul>
          ) : (
            <p className="rounded-xl border border-gray-200 p-6 text-center text-gray-500">{t('none')}</p>
          )}
        </div>
        {past.length > 0 && (
          <div>
            <h3 className="text-sm font-bold text-gray-500 mb-2">{t('past')}</h3>
            <ul className="rounded-xl border border-gray-200 divide-y divide-gray-100 max-h-[28rem] overflow-y-auto">{past.map((h) => row(h, true))}</ul>
          </div>
        )}
      </div>
    </section>
  );
}
