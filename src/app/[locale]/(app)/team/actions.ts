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
export async function reviewEntries(ids: string[], decision: Decision): Promise<Result> {
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every((id) => typeof id === 'string' && uuid.test(id))) return { ok: false, error: 'invalid' };
  if (!['Approved', 'Rejected', 'Pending'].includes(decision)) return { ok: false, error: 'invalid' };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub as string | undefined;
  if (!me || (await getRole(supabase, me)) !== 'lt') return { ok: false, error: 'notLt' };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: 'noServiceKey' };

  // Keep only entries of this LT's own staff.
  // Drafts haven't been sent, so they can't be checked.
  const { data: slips, error: readError } = await admin.from('overtime_slips').select('id, user_id').in('id', ids).neq('status', 'Draft');
  if (readError) return { ok: false, error: readError.message };
  const owners = [...new Set((slips ?? []).map((s) => s.user_id as string))];
  if (!owners.length) return { ok: false, error: 'invalid' };
  const { data: team } = await admin.from('profiles').select('id').in('id', owners).eq('lt_id', me);
  const mine = new Set((team ?? []).map((p) => p.id as string).filter((id) => id !== me));
  const allowed = (slips ?? []).filter((s) => mine.has(s.user_id)).map((s) => s.id as string);
  if (allowed.length !== ids.length) return { ok: false, error: 'notYourStaff' };

  const checked = decision !== 'Pending';
  const { error } = await admin
    .from('overtime_slips')
    .update({ status: decision, approved_by: checked ? me : null, approved_at: checked ? new Date().toISOString() : null })
    .in('id', allowed);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/[locale]', 'layout');
  return { ok: true, done: allowed.length };
}
