"use client";

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CountBadge, NavIcon, sectionOf, type NavLabels } from '@/components/nav/NavTabs';
import type { Kind } from '@/lib/viewer';

/**
 * Phones: the main sections in a bar at the bottom of the screen, in thumb
 * reach, like a native app on iPhone and Android. The raised middle button
 * adds an entry, with one tab on each side. Settings opens from the profile
 * photo in the header; the OT sheet from the Overtime screen's button.
 */
export function BottomNav({ locale, labels, kind, badge = 0 }: { locale: string; labels: NavLabels; kind: Kind; badge?: number }) {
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

  const item = (key: 'dashboard' | 'history' | 'admin' | 'settings' | 'team', href: string, label: string) => {
    // The Leading teachers and Staff pages are part of Admin on phones.
    const on = key === section || (key === 'admin' && (section === 'lts' || section === 'staff'));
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
        <span className="relative">
          <NavIcon name={key} className="w-6 h-6" />
          {key === 'team' && badge > 0 && <CountBadge n={badge} className="absolute -top-1.5 start-3.5 ring-2 ring-white" />}
        </span>
        <span className="max-w-full truncate leading-tight">{label}</span>
      </Link>
    );
  };

  const addButton = (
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
  );

  return (
    <nav
      aria-label="Main"
      className="md:hidden print:hidden fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur border-t border-gray-200 px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
    >
      {/* The office account has no personal sheet: just Admin and Settings. */}
      {kind === 'office' ? (
        <div className="grid grid-cols-2 items-center max-w-xs mx-auto">
          {item('admin', `/${locale}/admin`, labels.admin)}
          {item('settings', `/${locale}/settings`, labels.settings)}
        </div>
      ) : kind === 'lt' ? (
        // Leading teachers: their own sheet on one side, approvals and settings on the other.
        <div className="grid grid-cols-5 items-center max-w-lg mx-auto">
          {item('dashboard', `/${locale}/dashboard`, labels.dashboard)}
          {item('history', `/${locale}/history`, labels.history)}
          {addButton}
          {item('team', `/${locale}/team`, labels.team)}
          {item('settings', `/${locale}/settings`, labels.settings)}
        </div>
      ) : kind === 'admin' ? (
        // Staff who are also admins: two sections on each side of the add button.
        <div className="grid grid-cols-5 items-center max-w-lg mx-auto">
          {item('dashboard', `/${locale}/dashboard`, labels.dashboard)}
          {item('history', `/${locale}/history`, labels.history)}
          {addButton}
          {item('admin', `/${locale}/admin`, labels.admin)}
          {item('settings', `/${locale}/settings`, labels.settings)}
        </div>
      ) : (
        <div className="grid grid-cols-3 items-center max-w-lg mx-auto">
          {item('dashboard', `/${locale}/dashboard`, labels.dashboard)}
          {addButton}
          {item('history', `/${locale}/history`, labels.history)}
        </div>
      )}
    </nav>
  );
}
