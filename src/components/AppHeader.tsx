import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Logo } from '@/components/Logo';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { SignOutButton } from '@/components/SignOutButton';
import { Avatar } from '@/components/Avatar';
import { NavTabs, type NavLabels } from '@/components/nav/NavTabs';
import { createClient } from '@/lib/supabase/server';
import type { Kind } from '@/lib/viewer';

/**
 * Top bar of the main screens. Phones get a lean bar (crest, title, profile
 * picture): the sections are in the bottom bar and the language switch is in
 * Settings. Tablets and computers also show the tabs, language and sign-out.
 */
export async function AppHeader({ locale, labels, kind, badge }: { locale: string; labels: NavLabels; kind: Kind; badge?: Promise<number> }) {
  const office = kind === 'office';
  const t = await getTranslations({ locale, namespace: 'Dashboard' });

  // Profile picture for the header (links to Settings).
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  const { data: me } = userId && !office
    ? await supabase.from('profiles').select('full_name, avatar_url').eq('id', userId).maybeSingle()
    : { data: null };

  return (
    <header className="app-header print:hidden bg-white shadow-sm sticky top-0 z-40 border-b border-gray-200 pt-[env(safe-area-inset-top)] px-[env(safe-area-inset-left)]">
      <div className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-14 md:h-16 items-center gap-3">
          <Link href={`/${locale}/${office ? 'admin' : 'dashboard'}`} className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Logo className="w-9 h-9 sm:w-10 sm:h-10 shrink-0" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-xs sm:text-sm font-bold text-gray-500">{t('schoolName')}</span>
              <span className="block truncate text-[15px] sm:text-xl font-extrabold text-[#991525]">{t('appSubtitle')}</span>
            </span>
          </Link>

          <NavTabs locale={locale} labels={labels} kind={kind} badge={badge} />

          <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
            <div className="hidden md:block">
              <LanguageSwitcher />
            </div>
            {/* Phones have no Settings tab, so the photo carries the word "Settings"
                (admins' bottom bar has Settings, so not repeated up here). */}
            <Link
              href={`/${locale}/settings`}
              title={t('navSettings')}
              aria-label={t('navSettings')}
              className={`${kind !== 'staff' ? 'hidden md:flex' : 'flex'} shrink-0 items-center gap-2 rounded-full bg-gray-100 border border-gray-200 ps-1 pe-3 py-1 hover:bg-gray-200 md:p-0 md:bg-transparent md:border-0 md:hover:bg-transparent`}
            >
              {office ? (
                // The office account isn't a person: a settings icon, not a photo.
                <span className="w-8 h-8 md:w-9 md:h-9 rounded-full bg-[#991525]/10 text-[#991525] flex items-center justify-center" aria-hidden="true">
                  <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </span>
              ) : (
                <Avatar src={me?.avatar_url} name={me?.full_name} className="w-8 h-8 md:w-9 md:h-9 text-xs" />
              )}
              <span className="md:hidden text-sm font-bold text-gray-700 whitespace-nowrap">{t('navSettings')}</span>
            </Link>
            <SignOutButton locale={locale} label={t('signOut')} pendingLabel={t('signingOut')} />
          </div>
        </div>
      </div>
    </header>
  );
}
