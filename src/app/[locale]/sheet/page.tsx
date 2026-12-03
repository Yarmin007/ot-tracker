import { createClient } from '@/lib/supabase/server';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { SheetViewer } from '@/components/SheetViewer';
import { buildOtSheetSvgs } from '@/lib/sheetRender';
import { MONTH_KEYS, getPeriodRange, isValidPeriodId } from '@/lib/ot';
import type { SheetSlip } from '@/lib/sheetLayout';
import { approvedOnly, sheetOwner } from '@/lib/sheetAccess';

/** In-app view of a pay period's OT sheet (same drawing as the PDF), with a Back button. */
export default async function SheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ period?: string; user?: string }>;
}) {
  const { locale } = await params;
  const { period, user } = await searchParams;
  if (!isValidPeriodId(period)) redirect(`/${locale}/dashboard`);

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub as string | undefined;
  if (!userId) redirect(`/${locale}/login`);
  // The admin opening someone's sheet from the office dashboard.
  const owner = await sheetOwner(supabase, userId, user);
  if (!owner) redirect(`/${locale}/admin`);
  const { db, userId: ownerId } = owner;

  const { start, end, year, month, prevYear, prevMonth } = getPeriodRange(period);
  const [{ data: profile }, { data: slips }] = await Promise.all([
    db.from('profiles').select('*').eq('id', ownerId).maybeSingle(),
    approvedOnly(
      db
        .from('overtime_slips')
        .select('*')
        .eq('user_id', ownerId)
        .gte('date', start)
        .lte('date', end)
        .order('date', { ascending: true })
        .order('start_time', { ascending: true }),
      owner.other,
    ),
  ]);

  const pages = await buildOtSheetSvgs({
    profile,
    slips: (slips ?? []) as SheetSlip[],
    periodId: period,
    lang: locale === 'en' ? 'en' : 'dv',
  });

  const tOt = await getTranslations({ locale, namespace: 'Overtime' });
  const prev = tOt(`months.${MONTH_KEYS[prevMonth]}`);
  const cur = tOt(`months.${MONTH_KEYS[month]}`);
  const title =
    prevYear === year
      ? locale === 'dv' ? `${prev} 16 – ${cur} 15، ${year}` : `16 ${prev} – 15 ${cur} ${year}`
      : locale === 'dv' ? `${prevYear} ${prev} 16 – ${year} ${cur} 15` : `16 ${prev} ${prevYear} – 15 ${cur} ${year}`;

  return (
    <SheetViewer
      locale={locale}
      periodId={period}
      title={owner.other && profile?.full_name ? `${profile.full_name} · ${title}` : title}
      pages={pages}
      userId={owner.other ? ownerId : undefined}
    />
  );
}
