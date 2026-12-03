import { redirect } from 'next/navigation';
import { getViewer } from '@/lib/viewer';

export default async function IndexPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect(`/${locale}/login`);
  // The office account starts on the admin dashboard, everyone else on their overtime.
  redirect(`/${locale}/${viewer.kind === 'office' ? 'admin' : 'dashboard'}`);
}
