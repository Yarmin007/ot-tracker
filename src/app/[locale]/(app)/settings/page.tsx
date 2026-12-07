import { createClient } from '@/lib/supabase/server';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { cookies } from 'next/headers';
import { THEME_COOKIE, parseTheme } from '@/lib/theme';
import { ProfileForm } from '@/components/ProfileForm';
import { ReminderToggle } from '@/components/ReminderToggle';
import { InstallApp } from '@/components/InstallApp';
import { SignOutButton } from '@/components/SignOutButton';
import { AccountSettings } from '@/components/AccountSettings';
import { getHolidays, getLts } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { HolidaySettings } from '@/components/HolidaySettings';
import { todayInMaldives } from '@/lib/ot';
import { createAdminClient } from '@/lib/supabase/admin';

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ link?: string; msg?: string }>;
}) {
  const { locale } = await params;
  const { link, msg } = await searchParams;
  const t = await getTranslations({ locale, namespace: 'Settings' });
  const tDash = await getTranslations({ locale, namespace: 'Dashboard' });
  const supabase = await createClient();

  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub as string | undefined;
  if (!userId) redirect(`/${locale}/login`);

  // select('*') so this keeps working before the signature column is added.
  // getUser (not just the token claims) for the up-to-date sign-in methods.
  const [{ data: profile }, { data: userData }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.auth.getUser(),
  ]);
  const user = userData.user;
  // The office account has no personal sheet, so no profile, signature or reminders.
  // Admins (office or staff) also look after the school holidays here.
  const viewer = await getViewer();
  const kind = viewer?.kind ?? 'staff';
  const personal = kind !== 'office';
  const isAdmin = kind === 'admin' || kind === 'office';
  const service = createAdminClient();
  const [lts, holidays] = await Promise.all([
    service && personal && viewer ? getLts(service, viewer.userId) : [],
    isAdmin ? getHolidays(supabase) : [],
  ]);
  const providers = [...new Set((user?.identities ?? []).map((i) => i.provider))];

  const signOut = (
    <SignOutButton locale={locale} label={tDash('signOut')} pendingLabel={tDash('signingOut')} variant="full" />
  );

  return (
    <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <h1 className={`text-2xl font-extrabold text-gray-900 ${personal ? '' : 'mb-6'}`}>{personal ? t('title') : tDash('navSettings')}</h1>
      {personal && <p className="text-gray-500 mt-1 mb-6">{t('subtitle')}</p>}

      {/* Phones: quick settings first, then the rest. Computers: the profile on
          the left, quick settings in a column on the right that stays in view. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] items-start">
        <aside className="stagger space-y-4 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-24">
          {/* Phones: the language switch lives here (the header keeps it on bigger screens). */}
          <section className="md:hidden bg-white rounded-2xl border border-gray-200 shadow-sm p-4 flex items-center justify-between gap-4">
            <span className="font-bold text-gray-900">{t('language')}</span>
            <LanguageSwitcher showBoth />
          </section>
          <ThemeSwitcher initial={parseTheme((await cookies()).get(THEME_COOKIE)?.value)} />
          <InstallApp variant="card" />
          {personal && <ReminderToggle locale={locale} />}
          <div className="hidden lg:block pt-2">{signOut}</div>
        </aside>

        <div className="stagger space-y-6 min-w-0 lg:col-start-1 lg:row-start-1">
          {personal && <ProfileForm locale={locale} initial={profile} mode="settings" lts={lts.filter((l) => l.id !== userId)} />}
          {isAdmin && <HolidaySettings holidays={holidays} today={todayInMaldives()} />}
          <AccountSettings
            locale={locale}
            email={user?.email ?? ''}
            providers={providers}
            // Setting a password on a Google account doesn't add an "email" sign-in method,
            // so the app also records it in the user's metadata when one is set.
            hasPassword={providers.includes('email') || user?.user_metadata?.has_password === true}
            linkResult={link === 'ok' ? { ok: true } : link === 'error' ? { ok: false, message: msg } : undefined}
          />
          <div className="lg:hidden pb-4">{signOut}</div>
        </div>
      </div>
    </main>
  );
}
