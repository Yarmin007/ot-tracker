"use client";

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/Avatar';
import type { LtOption } from '@/lib/roles';

/**
 * Choose your LT: every LT as a card with their photo, name and designation.
 * Sends the choice as "ltId" with the form ("" = not chosen yet).
 */
export function LtPicker({ lts, initial }: { lts: LtOption[]; initial?: string | null }) {
  const t = useTranslations('Settings');
  const [chosen, setChosen] = useState(initial && lts.some((l) => l.id === initial) ? initial : '');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = lts.filter((l) => !q || `${l.name} ${l.designation}`.toLowerCase().includes(q) || l.id === chosen);
  // Once a supervisor is set, only the office can change it.
  const current = initial ? lts.find((l) => l.id === initial) : undefined;
  if (current) {
    return (
      <div>
        <p className="block text-base font-extrabold text-gray-900">{t('myLt')}</p>
        <div className="mt-3 flex items-center gap-3 rounded-xl border-2 border-gray-200 p-3">
          <Avatar src={current.avatarUrl} name={current.name} className="w-11 h-11 text-sm shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-gray-900 truncate">{current.name}</span>
            <span className="block text-xs text-gray-500 truncate">{current.designation || t('ltRole')}</span>
          </span>
        </div>
        <p className="mt-2 text-sm text-gray-500">{t('ltAskOffice')}</p>
      </div>
    );
  }

  const card = (id: string, body: React.ReactNode) => {
    const on = chosen === id;
    return (
      <label
        key={id || 'none'}
        className={`relative flex items-center gap-3 rounded-xl border-2 p-3 cursor-pointer transition-colors ${
          on ? 'border-[#991525] bg-[#991525]/[0.04]' : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
        }`}
      >
        <input type="radio" name="ltId" value={id} checked={on} onChange={() => setChosen(id)} className="sr-only" />
        {body}
        <span
          aria-hidden="true"
          className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${on ? 'bg-[#991525] text-white' : 'border-2 border-gray-300'}`}
        >
          {on && (
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </span>
      </label>
    );
  };

  return (
    <fieldset>
      <legend className="block text-base font-extrabold text-gray-900">{t('myLt')}</legend>
      <p className="text-sm text-gray-500 mt-1 mb-3">{t('myLtHint')}</p>
      {lts.length > 6 && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('ltSearch')}
          className="mb-3 block w-full border border-gray-300 rounded-xl px-3 py-2.5 text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#991525]/25 focus:border-[#991525]"
        />
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {shown.map((l) =>
          card(
            l.id,
            <>
              <Avatar src={l.avatarUrl} name={l.name} className="w-11 h-11 text-sm shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-gray-900 truncate">{l.name}</span>
                <span className="block text-xs text-gray-500 truncate">{l.designation || t('ltRole')}</span>
              </span>
            </>,
          ),
        )}
        {card(
          '',
          <span className="min-w-0 flex-1 ps-1">
            <span className="block font-bold text-gray-700">{t('ltNotChosen')}</span>
            <span className="block text-xs text-gray-500">{t('ltLater')}</span>
          </span>,
        )}
      </div>
    </fieldset>
  );
}
