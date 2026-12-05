"use client";

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/Avatar';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Logo } from '@/components/Logo';
import { SignOutButton } from '@/components/SignOutButton';
import { CountBadge, HREF, NavIcon, sectionOf } from '@/components/nav/NavTabs';
import school from '@/assets/school.webp';
import type { Kind } from '@/lib/viewer';

type Item = { key: keyof typeof HREF; label: string };

/**
 * Computers: the office screens' (and the LT's Approvals) menu down the side (the top header is hidden
 * there, see globals.css). Phones and tablets keep the header / bottom bar.
 */
export function AdminSidebar({
  locale,
  kind,
  me,
  badge = 0,
}: {
  locale: string;
  kind: Kind;
  /** Who is signed in: a person (admin) or the school office account. */
  me: { name: string; email: string; avatarUrl: string | null };
  /** Entries waiting for the LT (shown on Approvals). */
  badge?: number;
}) {
  const t = useTranslations('Dashboard');
  const section = sectionOf(usePathname());

  const office: Item[] = [
    { key: 'admin', label: t('sideDashboard') },
    { key: 'lts', label: t('navLts') },
    { key: 'staff', label: t('navStaff') },
  ];
  const lt: Item[] = [{ key: 'team', label: t('navTeam') }];
  const mine: Item[] = [
    { key: 'dashboard', label: t('navDashboard') },
    { key: 'history', label: t('navHistory') },
  ];

  const link = (i: Item) => {
    const on = section === i.key;
    return (
      <Link
        key={i.key}
        href={`/${locale}/${HREF[i.key]}`}
        aria-current={on ? 'page' : undefined}
        className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
          on ? 'bg-white/[0.14] text-white' : 'text-white/70 hover:bg-white/[0.07] hover:text-white'
        }`}
      >
        {on && <span className="absolute start-0 top-2 bottom-2 w-1 rounded-full bg-[#fdf301]" aria-hidden="true" />}
        <NavIcon name={i.key} className="w-[18px] h-[18px]" />
        <span className="truncate flex-1">{i.label}</span>
        {i.key === 'team' && badge > 0 && <CountBadge n={badge} onDark />}
      </Link>
    );
  };
  const group = (title: string, items: Item[]) => (
    <div>
      <p className="px-3 mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">{title}</p>
      <div className="space-y-0.5">{items.map(link)}</div>
    </div>
  );

  return (
    <aside className="hidden lg:flex print:hidden sticky top-0 h-screen w-64 shrink-0 flex-col bg-gradient-to-b from-[#8c1424] via-[#741020] to-[#4f0a13] text-white">
      {/* The school */}
      <Link href={`/${locale}/${kind === 'lt' ? 'team' : 'admin'}`} className="flex items-center gap-3 px-5 pt-6 pb-5">
        <Logo className="w-11 h-11 shrink-0 drop-shadow" />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-xs font-semibold text-white/65">{t('schoolName')}</span>
          <span className="block truncate text-base font-extrabold">{t('appSubtitle')}</span>
        </span>
      </Link>

      <nav className="flex-1 overflow-y-auto px-3 space-y-6" aria-label="Main">
        {kind === 'lt' ? group(t('sideLt'), lt) : group(t('sideOffice'), office)}
        {(kind === 'admin' || kind === 'lt') && group(t('sideMine'), mine)}
        <div className="space-y-0.5">{link({ key: 'settings', label: t('navSettings') })}</div>
      </nav>

      <div className="p-3 space-y-3">
        {/* A glimpse of the school */}
        <div className="relative h-28 rounded-2xl overflow-hidden ring-1 ring-white/15">
          <Image src={school} alt="" fill sizes="232px" placeholder="blur" className="object-cover object-[50%_62%]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#4f0a13]/80 via-transparent to-transparent" aria-hidden="true" />
          <span className="absolute inset-x-0 bottom-0 h-1 bg-[#fdf301]" aria-hidden="true" />
        </div>

        <LanguageSwitcher showBoth dark />

        {/* Who is signed in */}
        <div className="flex items-center gap-2.5 rounded-xl bg-black/15 p-2">
          <Link href={`/${locale}/settings`} className="flex items-center gap-2.5 min-w-0 flex-1 rounded-lg hover:opacity-90">
            {kind === 'office' ? (
              <span className="w-9 h-9 shrink-0 rounded-full bg-white/15 flex items-center justify-center" aria-hidden="true">
                <NavIcon name="admin" className="w-[18px] h-[18px]" />
              </span>
            ) : (
              <Avatar src={me.avatarUrl} name={me.name} className="w-9 h-9 text-xs shrink-0" />
            )}
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-bold">{me.name || t('sideOffice')}</span>
              <span className="block truncate text-[11px] text-white/60 font-latin" dir="ltr" style={{ textAlign: 'start' }} title={me.email}>{me.email}</span>
            </span>
          </Link>
          <SignOutButton locale={locale} label={t('signOut')} pendingLabel={t('signingOut')} variant="sidebar" />
        </div>
      </div>
    </aside>
  );
}
