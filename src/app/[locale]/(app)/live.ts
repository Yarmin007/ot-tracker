'use server';

import { createHash } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRole } from '@/lib/roles';
import { getPeriodId, getPeriodRange, openFrom } from '@/lib/ot';

const PAGE = 1000; // a request returns at most 1000 rows
const SLICE = 150; // ids per request (keeps the address short)

type Row = { id: string; status: string | null; date?: string; start_time?: string; end_time?: string; reason?: string | null };

/** Every row a query matches, read in pages (one request stops at 1000 rows). */
async function readAll(query: () => { order: (c: string) => { range: (a: number, b: number) => PromiseLike<{ data: unknown[] | null }> } }) {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data } = await query().order('id').range(from, from + PAGE - 1);
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE) return rows;
  }
}

/** First day of the sheet before today's: what the screens show besides open items. */
function recentFrom() {
  const start = openFrom();
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return getPeriodRange(getPeriodId(d.toISOString().slice(0, 10))).start;
}

/**
 * A short fingerprint of what the signed-in person's screens show. The browser
 * asks for it now and then and reloads only when it changes. Only what can
 * still change is read (entries not checked yet, and the last two sheets), so
 * it stays quick however much history there is.
 */
export async function liveStamp(): Promise<string> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub as string | undefined;
  if (!me) return '';
  const since = recentFrom();

  const parts: string[] = [];
  // My entries: open ones of any month, and everything on the last two sheets.
  const mine = await readAll(() =>
    supabase.from('overtime_slips').select('id, status').eq('user_id', me).or(`date.gte.${since},status.in.(Draft,Pending,Rejected)`),
  );
  for (const s of mine) parts.push(`${s.id}:${s.status}`);

  if ((await getRole(supabase, me)) === 'lt') {
    const admin = createAdminClient();
    if (admin) {
      const { data: team } = await admin.from('profiles').select('id').eq('lt_id', me);
      const ids = (team ?? []).map((p) => p.id as string).filter((id) => id !== me).sort();
      parts.push(`team:${ids.join(',')}`);
      for (let i = 0; i < ids.length; i += SLICE) {
        const some = ids.slice(i, i + SLICE);
        // Waiting (any month, with their details: staff can still change them),
        // and what was checked on the last two sheets.
        const rows = await readAll(() =>
          (admin as SupabaseClient)
            .from('overtime_slips')
            .select('id, status, date, start_time, end_time, reason')
            .in('user_id', some)
            .neq('status', 'Draft')
            .or(`status.eq.Pending,date.gte.${since}`),
        );
        for (const s of rows) parts.push(`t${s.id}:${s.status}:${s.date}:${s.start_time}:${s.end_time}:${s.reason}`);
      }
    }
  }
  return createHash('sha1').update(parts.sort().join('|')).digest('hex').slice(0, 16);
}
