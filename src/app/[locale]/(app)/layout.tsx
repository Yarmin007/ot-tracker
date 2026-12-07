import { getTranslations } from 'next-intl/server';
import { AppHeader } from '@/components/AppHeader';
import { AppStatus } from '@/components/AppStatus';
import { BottomNav } from '@/components/nav/BottomNav';
import { LiveRefresh } from '@/components/LiveRefresh';
import { getViewer } from '@/lib/viewer';
import { countWaiting } from '@/lib/teamData';
import { AdminSidebar } from '@/components/admin/AdminSidebar';

/**
 * Shared frame of the Overtime, History and Settings screens. The header and
 * the phones' bottom bar live here, so they stay put while switching between
 * sections (only the page area below shows a loading placeholder).
 * Staff and supervisors get the menu down the side on computers on all their screens
 * (the top header is hidden there, see globals.css).
 */
export default async function AppLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Dashboard' });
  const labels = {
    dashboard: t('navDashboard'),
    history: t('navHistory'),
    settings: t('navSettings'),
    add: t('navAdd'),
    admin: t('navAdmin'),
    lts: t('navLts'),
    staff: t('navStaff'),
    team: t('navTeam'),
  };
  const viewer = await getViewer();
  const kind = viewer?.kind ?? 'staff';
  // Supervisors: how many entries wait for them (a count on the menu). Not
  // awaited: the page shows straight away and the number follows.
  const badge = viewer && kind === 'lt' ? countWaiting(viewer.userId) : undefined;
  let me = { name: '', email: viewer?.email ?? '', avatarUrl: null as string | null };
  if (viewer && (kind === 'lt' || kind === 'staff')) {
    const { data } = await viewer.supabase.from('profiles').select('full_name, avatar_url').eq('id', viewer.userId).maybeSingle();
    me = { ...me, name: data?.full_name ?? '', avatarUrl: data?.avatar_url ?? null };
  }

  return (
    <div className={`min-h-screen bg-app ${locale === 'dv' ? 'text-base md:text-lg' : 'text-sm'}`}>
      <AppHeader locale={locale} labels={labels} kind={kind} badge={badge} />
      <AppStatus offlineText={t('offline')} />
      {/* Statuses and the supervisor's list update by themselves (not for the office account). */}
      {kind !== 'office' && <LiveRefresh />}
      {/* Room for the bottom bar on phones. */}
      <div className="pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0">
        {kind === 'lt' || kind === 'staff' ? (
          <div data-admin-shell className="lg:flex lg:items-start">
            <AdminSidebar locale={locale} kind={kind} me={me} badge={badge} />
            <div className="flex-1 min-w-0">{children}</div>
          </div>
        ) : (
          children
        )}
      </div>
      <BottomNav locale={locale} labels={labels} kind={kind} badge={badge} />
    </div>
  );
}
