"use client";

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/Avatar';
import type { Role } from '@/lib/roles';

// Shared pieces of the office screens (dashboard, leading teachers, staff).

export type StaffRow = {
  id: string;
  email: string;
  name: string;
  designation: string;
  avatarUrl: string | null;
  /** Record card number (tells apart people with the same name). */
  cardNo: string;
  slips: number;
  role: Role;
  /** Their LT (only set when that person really is an LT). */
  ltId: string | null;
  /** The school office's account (not a person: no overtime, no LT). */
  office: boolean;
  blocked: boolean;
};

export const panel = 'bg-white rounded-2xl border border-gray-200 shadow-sm';
export const th = 'px-4 py-3 text-xs font-bold text-gray-500 whitespace-nowrap';
export const inputCls =
  'block w-full border border-gray-300 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#991525]/25 focus:border-[#991525]';
export const selectCls =
  'w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#991525]/25 focus:border-[#991525] disabled:opacity-50 cursor-pointer';

/** Saves through a server action, then reloads the page data. */
export function useSave() {
  const router = useRouter();
  const t = useTranslations('Admin');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const save = (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error === 'lastAdmin' ? t('lastAdmin') : r.error === 'noLtColumn' ? t('ltRunSql') : r.error === 'runSql' ? t('sheetRunSql') : t('saveFailed'));
      router.refresh();
      setBusy(null);
    });
  };
  return { busy, error, save };
}

export const ErrorNote = ({ text }: { text: string | null }) =>
  text ? <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm font-semibold">{text}</p> : null;

/** Person avatar, or a plain badge for the office (admin) account. */
export function Face({ s, size = 'w-8 h-8 text-[11px]' }: { s: Pick<StaffRow, 'avatarUrl' | 'name' | 'email' | 'office'>; size?: string }) {
  if (s.office) {
    return (
      <span className={`${size} shrink-0 rounded-full bg-[#991525]/10 text-[#991525] flex items-center justify-center`} aria-hidden="true">
        <svg className="w-1/2 h-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
        </svg>
      </span>
    );
  }
  return <Avatar src={s.avatarUrl} name={s.name || s.email} className={size} />;
}


/**
 * Page title of an office screen. Phones and tablets: a maroon card across the
 * top (like the home screens); computers: a plain title. Put it first on the page.
 */
export function AdminTitle({ title, note, children }: { title: string; note?: string; children?: React.ReactNode }) {
  return (
    <>
      <div className="hero-in lg:hidden print:hidden -mx-4 sm:-mx-6 -mt-6 sm:-mt-8 rounded-b-[1.75rem] bg-gradient-to-br from-[#a3182b] via-[#861325] to-[#5a0b16] text-white px-5 sm:px-6 pt-5 pb-6 shadow-[0_10px_24px_-14px_rgba(80,10,20,0.6)] relative overflow-hidden">
        <span className="pointer-events-none absolute -top-16 -end-16 w-48 h-48 rounded-full bg-white/[0.07]" aria-hidden="true" />
        <h1 className="relative text-2xl sm:text-3xl font-extrabold">{title}</h1>
        {note && <p className="relative mt-1 text-sm text-white/75">{note}</p>}
      </div>
      {children && <div className="lg:hidden flex">{children}</div>}
      <div className="home-in hidden lg:flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold text-gray-900">{title}</h1>
          {note && <p className="text-sm text-gray-500 mt-1 max-w-3xl">{note}</p>}
        </div>
        {children}
      </div>
    </>
  );
}

/**
 * Phones: the office screens side by side under the Admin button (bigger
 * screens have them as tabs in the header).
 */
export function AdminSubnav({ locale }: { locale: string }) {
  const t = useTranslations('Dashboard');
  const path = usePathname();
  const items = [
    { href: `/${locale}/admin`, label: t('navAdmin'), on: !/\/admin\/(lts|staff)/.test(path) },
    { href: `/${locale}/admin/lts`, label: t('navLtsShort'), on: path.includes('/admin/lts') },
    { href: `/${locale}/admin/staff`, label: t('navStaff'), on: path.includes('/admin/staff') },
  ];
  return (
    <nav className="md:hidden grid grid-cols-3 gap-1 p-1 rounded-xl bg-gray-100" aria-label={t('navAdmin')}>
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.on ? 'page' : undefined}
          className={`text-center rounded-lg px-2 py-2 text-sm font-bold truncate ${i.on ? 'bg-white text-[#991525] shadow-sm' : 'text-gray-500'}`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export type { Role };
