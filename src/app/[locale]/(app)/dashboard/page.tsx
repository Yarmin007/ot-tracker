import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { DashboardClient, type DashboardSlip } from '@/components/DashboardClient';
import { getPeriodId, todayInMaldives } from '@/lib/ot';
import { fetchAllSlips } from '@/lib/slips';
import { getHolidays } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { createAdminClient } from '@/lib/supabase/admin';
import { getLockedPeriods } from '@/lib/sheetLocks';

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
  const [slips, holidays, { firstName, supervisor }, lockedPeriods] = await Promise.all([
    fetchAllSlips<DashboardSlip>(supabase, userId),
    getHolidays(supabase),
    getPeople(supabase, userId),
    getLockedPeriods(supabase),
  ]);

  return (
    <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <DashboardClient
          locale={locale}
          slips={slips}
          currentPeriodId={getPeriodId(todayInMaldives())}
          today={todayInMaldives()}
          holidays={holidays}
          supervisor={supervisor}
          firstName={firstName}
          lockedPeriods={lockedPeriods}
        />
    </main>
  );
}

/** The person's first name (for the greeting) and who checks their overtime (read with the server key). */
async function getPeople(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data: me } = await supabase.from('profiles').select('full_name, lt_id').eq('id', userId).maybeSingle();
  const firstName = (me?.full_name ?? '').trim().split(/\s+/)[0] ?? '';
  if (!me?.lt_id) return { firstName, supervisor: null };
  const admin = createAdminClient();
  const { data } = admin ? await admin.from('profiles').select('full_name').eq('id', me.lt_id).maybeSingle() : { data: null };
  return { firstName, supervisor: { name: data?.full_name?.trim() || '' } };
}
