import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { DashboardClient, type DashboardSlip } from '@/components/DashboardClient';
import { getPeriodId, todayInMaldives } from '@/lib/ot';
import { fetchAllSlips } from '@/lib/slips';
import { getHolidays } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { createAdminClient } from '@/lib/supabase/admin';

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const supabase = await createClient();

  // getClaims verifies the session JWT (locally with asymmetric signing keys).
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub as string | undefined;
  if (!userId) redirect(`/${locale}/login`);
  // The office account isn't a person: no personal sheet.
  if ((await getViewer())?.kind === 'office') redirect(`/${locale}/admin`);

  // One query for all slips; switching periods and the add/edit windows are
  // handled in the browser, so they need no further round trips.
  const [slips, holidays, supervisor] = await Promise.all([fetchAllSlips<DashboardSlip>(supabase, userId), getHolidays(supabase), getSupervisor(supabase, userId)]);

  return (
    <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <DashboardClient
          locale={locale}
          slips={slips}
          currentPeriodId={getPeriodId(todayInMaldives())}
          today={todayInMaldives()}
          holidays={holidays}
          supervisor={supervisor}
        />
    </main>
  );
}

/** Who checks this person's overtime (their name is read with the server key). */
async function getSupervisor(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data: me } = await supabase.from('profiles').select('lt_id').eq('id', userId).maybeSingle();
  if (!me?.lt_id) return null;
  const admin = createAdminClient();
  const { data } = admin ? await admin.from('profiles').select('full_name').eq('id', me.lt_id).maybeSingle() : { data: null };
  return { name: data?.full_name?.trim() || '' };
}
