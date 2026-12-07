import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getPeriodRange, isValidPeriodId } from '@/lib/ot';
import { buildOtSheetPdf } from '@/lib/sheetRender';
import { approvedOnly, sheetOwner } from '@/lib/sheetAccess';

export async function GET(request: NextRequest) {
  try {
    return await buildExport(request);
  } catch (err) {
    // Log the real cause on the server and show a plain message instead of a blank 500 page.
    // (The details stay in the server log, not on the page.)
    console.error('[export] failed:', err);
    return new NextResponse('The sheet could not be made. Please try again. / ޝީޓު ހެދިއެއް ނުދިޔައީ. އަލުން މަސައްކަތްކުރައްވާ', {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}

async function buildExport(request: NextRequest) {
  const supabase = await createClient();

  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub as string | undefined;
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const period = request.nextUrl.searchParams.get('period');
  const periodId = isValidPeriodId(period) ? period : null;

  // The admin can download anyone's sheet (?user=<id>).
  const owner = await sheetOwner(supabase, userId, request.nextUrl.searchParams.get('user'));
  if (!owner) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { db, userId: ownerId } = owner;

  const { data: profile } = await db.from('profiles').select('*').eq('id', ownerId).maybeSingle();
  if (!profile) {
    return NextResponse.json({ error: 'Profile not found. Please complete onboarding first.' }, { status: 404 });
  }

  let query = db
    .from('overtime_slips')
    .select('*')
    .eq('user_id', ownerId)
    .order('date', { ascending: true })
    .order('start_time', { ascending: true });

  // Only export the selected 16th-to-15th pay period.
  if (periodId) {
    const { start, end } = getPeriodRange(periodId);
    query = query.gte('date', start).lte('date', end);
  }

  // The admin's copy of someone's sheet: approved entries only.
  const { data: slips, error } = await approvedOnly(query, owner.other);
  if (error) throw new Error(`Could not load slips: ${error.message}`);

  // English app users get the English form; everyone else the Dhivehi one.
  const lang = request.nextUrl.searchParams.get('lang') === 'en' ? 'en' : 'dv';
  const pdf = await buildOtSheetPdf({ profile, slips: slips ?? [], periodId, lang });

  // HTTP headers must be ASCII: provide an ASCII fallback plus an RFC 5987 UTF-8 filename.
  const baseName = `OT_Sheet_${String(profile.full_name || 'export').trim().replace(/\s+/g, '_')}${periodId ? `_${periodId}` : ''}.pdf`;
  const asciiName = baseName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');

  return new NextResponse(Buffer.from(pdf), {
    status: 200,
    headers: {
      // ?inline=1 opens the PDF in the browser's viewer (Sheet Preview); otherwise download.
      'Content-Disposition': `${request.nextUrl.searchParams.get('inline') === '1' ? 'inline' : 'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(baseName)}`,
      'Content-Type': 'application/pdf',
      'Cache-Control': 'no-store',
    },
  });
}
