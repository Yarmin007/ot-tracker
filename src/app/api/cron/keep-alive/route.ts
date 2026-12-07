import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

// A tiny daily read so the free Supabase database isn't paused during long
// school holidays (it pauses after a week without any use).
// Called by Vercel Cron (see vercel.json) with `Authorization: Bearer $CRON_SECRET`.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'not-configured' }, { status: 500 });
  const { error } = await admin.from('holidays').select('date', { count: 'exact', head: true });
  if (error) return NextResponse.json({ error: 'database' }, { status: 500 });
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
