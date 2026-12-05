import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { countWaiting } from '@/lib/teamData';
import { getViewer } from '@/lib/viewer';

/**
 * The LT's Approvals screen: on computers, the same menu down the side as the
 * office screens, instead of the top header.
 */
export default async function TeamLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const viewer = await getViewer();
  let me = { name: '', email: viewer?.email ?? '', avatarUrl: null as string | null };
  let badge = 0;
  if (viewer) {
    const [{ data }, waiting] = await Promise.all([
      viewer.supabase.from('profiles').select('full_name, avatar_url').eq('id', viewer.userId).maybeSingle(),
      viewer.kind === 'lt' ? countWaiting(viewer.userId) : 0,
    ]);
    me = { ...me, name: data?.full_name ?? '', avatarUrl: data?.avatar_url ?? null };
    badge = waiting;
  }

  return (
    <div data-admin-shell className="lg:flex lg:items-start">
      {viewer && <AdminSidebar locale={locale} kind={viewer.kind} me={me} badge={badge} />}
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}
