"use client";

import { useTranslations } from 'next-intl';
import { getPeriodRange } from '@/lib/ot';

/**
 * Top of the home screens (staff and supervisor): hello, which sheet (tap to
 * change), and how long until it closes. Phones and tablets get a maroon card
 * with a countdown bar (like the computer's side menu); computers keep a plain
 * line, with `actions` beside it.
 */
export function HelloHeader({
  title,
  periods,
  value,
  onChange,
  labelOf,
  currentPeriodId,
  today,
  actions,
}: {
  title: string;
  periods: string[];
  value: string;
  onChange: (id: string) => void;
  labelOf: (id: string) => string;
  currentPeriodId: string;
  today: string | null;
  actions?: React.ReactNode;
}) {
  const t = useTranslations('Overtime');
  const td = useTranslations('Dashboard');

  // Days left on the current sheet (it closes on the 15th).
  let left: number | null = null;
  let passed = 0;
  if (value === currentPeriodId && today) {
    const { start, end } = getPeriodRange(currentPeriodId);
    const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
    const total = day(end) - day(start) + 1;
    left = Math.max(0, Math.round(day(end) - day(today)));
    passed = (100 * (total - left)) / total;
  }

  const select = (dark: boolean) => (
    <label className={`relative inline-flex items-center cursor-pointer ${dark ? 'text-white' : 'text-gray-900'}`}>
      <select
        aria-label={t('selectPeriod')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`appearance-none field-sizing-content bg-transparent font-bold cursor-pointer focus:outline-none rounded ${
          dark ? 'pe-5 focus-visible:ring-2 focus-visible:ring-white/50' : 'pe-4 focus-visible:ring-2 focus-visible:ring-[#991525]/30'
        }`}
      >
        {periods.map((id) => (
          <option key={id} value={id} className="text-gray-900">
            {labelOf(id)}
          </option>
        ))}
      </select>
      <svg className={`pointer-events-none absolute end-0 w-3.5 h-3.5 ${dark ? 'text-white/80' : 'text-gray-500'}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" />
      </svg>
    </label>
  );

  return (
    <>
      {/* Phones and tablets: a maroon card across the top */}
      <div className="hero-in lg:hidden print:hidden -mx-4 sm:-mx-6 -mt-6 sm:-mt-8 mb-4 rounded-b-[1.75rem] bg-gradient-to-br from-[#a3182b] via-[#861325] to-[#5a0b16] text-white px-5 sm:px-6 pt-5 pb-5 shadow-[0_10px_24px_-14px_rgba(80,10,20,0.6)] relative overflow-hidden">
        {/* soft light in the corner */}
        <span className="pointer-events-none absolute -top-16 -end-16 w-48 h-48 rounded-full bg-white/[0.07]" aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-20 -start-10 w-40 h-40 rounded-full bg-[#fdf301]/[0.06]" aria-hidden="true" />

        <h1 className="relative text-2xl sm:text-3xl font-extrabold truncate">{title}</h1>
        <div className="relative mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 ring-1 ring-white/15 ps-3 pe-2.5 py-1 text-sm">
          <span className="text-white/70 font-semibold">{t('sheetLabel')}</span>
          {select(true)}
        </div>

        {left !== null && (
          <div className="relative mt-4 rounded-2xl bg-black/15 ring-1 ring-white/10 px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-white/70">{td('sheetClosesIn')}</span>
              <span className="text-xl font-extrabold leading-none">{td('daysCount', { n: left })}</span>
            </div>
            <div className="mt-2.5 h-1.5 rounded-full bg-white/15 overflow-hidden" aria-hidden="true">
              <div className="grow-x h-full rounded-full bg-[#fdf301]" style={{ width: `${passed}%` }} />
            </div>
          </div>
        )}

      </div>
      {/* Tablets have no bottom bar: the buttons go under the card */}
      {actions && <div className="hidden md:flex lg:hidden print:hidden mb-4 gap-2">{actions}</div>}

      {/* Computers: a plain line */}
      <div className="home-in hidden lg:flex print:hidden mb-4 flex-wrap items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold text-gray-900 truncate">{title}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm font-semibold text-gray-500">
            <span>{t('sheetLabel')}</span>
            {select(false)}
            {left !== null && <span>· {t('closesIn', { count: left })}</span>}
          </div>
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
    </>
  );
}
