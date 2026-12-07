'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRole } from '@/lib/roles';

type Result = { ok: true; done: number } | { ok: false; error: string };
export type Decision = 'Approved' | 'Rejected' | 'Pending';

/**
 * An LT approves entries, sends them back, or (undo) puts them back to
 * waiting. Only entries of staff who are under this LT are changed; never
 * the LT's own.
 */
/** Ids per database request (keeps each request's address short). */
const SLICE = 150;
const slices = <T>(list: T[]): T[][] => Array.from({ length: Math.ceil(list.length / SLICE) }, (_, i) => list.slice(i * SLICE, i * SLICE + SLICE));

export async function reviewEntries(ids: string[], decision: Decision): Promise<Result> {
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!Array.isArray(ids) || !ids.length || ids.length > 5000 || !ids.every((id) => typeof id === 'string' && uuid.test(id))) return { ok: false, error: 'invalid' };
  if (!['Approved', 'Rejected', 'Pending'].includes(decision)) return { ok: false, error: 'invalid' };
  ids = [...new Set(ids)];

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub as string | undefined;
  if (!me || (await getRole(supabase, me)) !== 'lt') return { ok: false, error: 'notLt' };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: 'noServiceKey' };

  // Keep only entries of this LT's own staff.
  // Drafts haven't been sent, so they can't be checked.
  const slips: { id: string; user_id: string }[] = [];
  for (const part of slices(ids)) {
    const { data, error } = await admin.from('overtime_slips').select('id, user_id').in('id', part).neq('status', 'Draft');
    if (error) return { ok: false, error: error.message };
    slips.push(...((data ?? []) as { id: string; user_id: string }[]));
  }
  const owners = [...new Set(slips.map((s) => s.user_id))];
  if (!owners.length) return { ok: false, error: 'invalid' };
  const mine = new Set<string>();
  for (const part of slices(owners)) {
    const { data } = await admin.from('profiles').select('id').in('id', part).eq('lt_id', me);
    const team = (data ?? []) as { id: string }[];
    for (const p of team) if (p.id !== me) mine.add(p.id);
  }
  const allowed = slips.filter((s) => mine.has(s.user_id)).map((s) => s.id);
  if (allowed.length !== ids.length) return { ok: false, error: 'notYourStaff' };

  const checked = decision !== 'Pending';
  const values = { status: decision, approved_by: checked ? me : null, approved_at: checked ? new Date().toISOString() : null };
  for (const part of slices(allowed)) {
    const { error } = await admin.from('overtime_slips').update(values).in('id', part);
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath('/[locale]', 'layout');
  return { ok: true, done: allowed.length };
}
