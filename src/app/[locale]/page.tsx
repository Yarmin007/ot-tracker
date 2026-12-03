import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { getRole } from '@/lib/roles';

export default async function IndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const supabase = await createClient();

  // Verify if a session exists
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub;

  if (user) {
    // Admins start on the admin dashboard, everyone else on their overtime.
    redirect(`/${locale}/${(await getRole(supabase, user as string)) === 'admin' ? 'admin' : 'dashboard'}`);
  } else {
    // If not authenticated, automatically redirect to login page
    redirect(`/${locale}/login`);
  }
}