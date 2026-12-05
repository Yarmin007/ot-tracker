"use client";

import { Suspense, use } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Kind } from '@/lib/viewer';

export type NavLabels = { dashboard: string; history: string; settings: string; add: string; admin: string; lts: string; staff: string; team: string };

const ICONS = {
  admin: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  dashboard: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  history: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  settings: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  lts: 'M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z',
  team: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  staff: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
} as const;

/** Where each section lives. */
export const HREF: Record<keyof typeof ICONS, string> = {
  dashboard: 'dashboard',
  history: 'history',
  settings: 'settings',
  admin: 'admin',
  lts: 'admin/lts',
  staff: 'admin/staff',
  team: 'team',
};

export const NavIcon = ({ name, className = 'w-4 h-4' }: { name: keyof typeof ICONS; className?: string }) => (
  <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={ICONS[name]} />
  </svg>
);

/** Small red count (entries waiting for the LT). */
export const CountBadge = ({ n, className = '', onDark = false }: { n: number; className?: string; onDark?: boolean }) => (
  <span className={`min-w-5 h-5 px-1.5 rounded-full ${onDark ? 'bg-[#fdf301] text-[#4f0a13]' : 'bg-[#991525] text-white'} text-[11px] font-bold leading-5 text-center tabular-nums ${className}`} dir="ltr">
    {n > 99 ? '99+' : n}
  </span>
);

/**
 * The waiting count, filled in when it arrives: the page doesn't wait for it.
 * `count` is a promise started on the server.
 */
export function LiveCount({ count, className = '', onDark = false }: { count?: Promise<number>; className?: string; onDark?: boolean }) {
  if (!count) return null;
  return (
    <Suspense fallback={null}>
      <CountFrom count={count} className={className} onDark={onDark} />
    </Suspense>
  );
}
function CountFrom({ count, className, onDark }: { count: Promise<number>; className: string; onDark: boolean }) {
  const n = use(count);
  return n > 0 ? <CountBadge n={n} className={className} onDark={onDark} /> : null;
}

/** Which main section a path belongs to ("/en/admin/lts" -> "lts"). */
export const sectionOf = (pathname: string) => {
  const [, , first = '', second = ''] = pathname.split('/');
  return first === 'admin' && (second === 'lts' || second === 'staff') ? second : first;
};

/** Which sections each kind of account has. */
export const SECTIONS: Record<Kind, (keyof typeof ICONS)[]> = {
  staff: ['dashboard', 'history', 'settings'],
  lt: ['dashboard', 'history', 'team', 'settings'],
  admin: ['dashboard', 'history', 'admin', 'lts', 'staff', 'settings'],
  office: ['admin', 'lts', 'staff', 'settings'],
};

/** The section tabs in the header (tablets and computers). */
export function NavTabs({ locale, labels, kind, badge }: { locale: string; labels: NavLabels; kind: Kind; badge?: Promise<number> }) {
  const section = sectionOf(usePathname());
  const tabs = SECTIONS[kind].map((key) => ({ key, href: `/${locale}/${HREF[key]}`, label: labels[key] }));
  // Many tabs: icons only on mid-size screens, words from wide screens up.
  const crowded = tabs.length > 4;
  return (
    <nav className="hidden md:flex items-center gap-1" aria-label="Main">
      {tabs.map((tab) => {
        const on = tab.key === section;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={on ? 'page' : undefined}
            title={tab.label}
            className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
              on ? 'bg-[#991525]/10 text-[#991525]' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            <NavIcon name={tab.key} />
            <span className={crowded ? 'hidden xl:inline' : ''}>{tab.label}</span>
            {tab.key === 'team' && <LiveCount count={badge} />}
          </Link>
        );
      })}
    </nav>
  );
}
