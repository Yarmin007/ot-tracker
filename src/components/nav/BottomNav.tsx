"use client";

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { NavIcon, sectionOf, type NavLabels } from '@/components/nav/NavTabs';

/**
 * Phones: the main sections in a bar at the bottom of the screen, in thumb
 * reach, like a native app on iPhone and Android. The raised middle button
 * adds an entry, with one tab on each side. Settings opens from the profile
 * photo in the header; the OT sheet from the Overtime screen's button.
 */
export function BottomNav({ locale, labels, isAdmin = false }: { locale: string; labels: NavLabels; isAdmin?: boolean }) {
  const section = sectionOf(usePathname());
  const router = useRouter();

  const add = () => {
    if (section === 'dashboard') {
      // Same as the dashboard's own Add button: its own history entry, so Back closes it.
      const params = new URLSearchParams(window.location.search);
      params.set('modal', 'add');
      params.delete('editId');
      window.history.pushState({ otModal: true }, '', `?${params.toString()}`);
    } else {
      router.push(`/${locale}/dashboard?modal=add`);
    }
  };

  const item = (key: 'dashboard' | 'history' | 'admin' | 'settings', href: string, label: string) => {
    const on = key === section;
    return (
      <Link
        href={href}
        aria-current={on ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-0.5 min-w-0 h-14 rounded-xl font-bold transition-colors ${
          locale === 'dv' ? 'text-[13px]' : 'text-[11px]'
        } ${
          on ? 'text-[#991525]' : 'text-gray-500 active:bg-gray-100'
        }`}
      >
        <NavIcon name={key} className="w-6 h-6" />
        <span className="max-w-full truncate leading-tight">{label}</span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Main"
      className="md:hidden print:hidden fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur border-t border-gray-200 px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
    >
      {/* Admins get two tabs on each side: Admin, Overtime | ＋ | History, Settings. */}
      <div className={`grid ${isAdmin ? 'grid-cols-5' : 'grid-cols-3'} items-center max-w-lg mx-auto`}>
        {isAdmin && item('admin', `/${locale}/admin`, labels.admin)}
        {item('dashboard', `/${locale}/dashboard`, labels.dashboard)}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={add}
            aria-label={labels.add}
            className="-mt-6 w-14 h-14 rounded-full bg-[#991525] text-white shadow-lg shadow-[#991525]/30 ring-4 ring-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" /></svg>
          </button>
        </div>
        {item('history', `/${locale}/history`, labels.history)}
        {isAdmin && item('settings', `/${locale}/settings`, labels.settings)}
      </div>
    </nav>
  );
}
