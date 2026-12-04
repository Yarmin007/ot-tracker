import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { getViewer } from '@/lib/viewer';

/**
 * The office screens (dashboard, leading teachers, staff). On computers they
 * get a menu down the side instead of the top header.
 */
export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const viewer = await getViewer();
  let me = { name: '', email: viewer?.email ?? '', avatarUrl: null as string | null };
  if (viewer && viewer.kind !== 'office') {
    const { data } = await viewer.supabase.from('profiles').select('full_name, avatar_url').eq('id', viewer.userId).maybeSingle();
    me = { ...me, name: data?.full_name ?? '', avatarUrl: data?.avatar_url ?? null };
  }

  return (
    <div data-admin-shell className="lg:flex lg:items-start">
      {viewer && <AdminSidebar locale={locale} kind={viewer.kind} me={me} />}
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}
