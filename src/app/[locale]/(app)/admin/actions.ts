'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRole, missingLtColumn, type Role } from '@/lib/roles';
import { getPeriodRange, isFriday, isValidPeriodId, todayInMaldives } from '@/lib/ot';

type Result = { ok: true } | { ok: false; error: string };

/** The service-role client, only after checking the caller is an admin. */
async function asAdmin() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId || (await getRole(supabase, userId)) !== 'admin') return { error: 'notAdmin' as const };
  const admin = createAdminClient();
  if (!admin) return { error: 'noServiceKey' as const };
  return { admin, userId };
}

const isRealDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const refresh = () => revalidatePath('/[locale]', 'layout');

export async function setRole(targetId: string, role: Role): Promise<Result> {
  const ctx = await asAdmin();
  if ('error' in ctx) return { ok: false, error: ctx.error! };
  const { admin } = ctx;
  if (!/^[0-9a-f-]{36}$/i.test(targetId) || !['teacher', 'lt', 'admin'].includes(role)) return { ok: false, error: 'invalid' };

  // Never leave the app without an admin.
  if (role !== 'admin') {
    const { data: admins } = await admin.from('user_roles').select('user_id').eq('role', 'admin');
    if ((admins ?? []).every((a) => a.user_id === targetId)) return { ok: false, error: 'lastAdmin' };
  }

  // Someone who stops being an LT: their staff go back to "no LT".
  if (role !== 'lt') {
    const { error: clearError } = await admin.from('profiles').update({ lt_id: null }).eq('lt_id', targetId);
    if (clearError && !missingLtColumn(clearError)) return { ok: false, error: clearError.message };
  }

  const { error } =
    role === 'teacher'
      ? await admin.from('user_roles').delete().eq('user_id', targetId)
      : await admin.from('user_roles').upsert({ user_id: targetId, role });
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

export async function addHoliday(date: string, name: string): Promise<Result> {
  const ctx = await asAdmin();
  if ('error' in ctx) return { ok: false, error: ctx.error! };
  if (!isRealDate(date)) return { ok: false, error: 'invalid' };
  const { admin } = ctx;
  const { error } = await admin.from('holidays').upsert({ date, name: name.trim().slice(0, 80) });
  if (error) return { ok: false, error: error.message };
  // Entries already made on that day become holiday overtime.
  await admin.from('overtime_slips').update({ is_holiday: true }).eq('date', date);
  refresh();
  return { ok: true };
}

export async function removeHoliday(date: string): Promise<Result> {
  const ctx = await asAdmin();
  if ('error' in ctx) return { ok: false, error: ctx.error! };
  if (!isRealDate(date)) return { ok: false, error: 'invalid' };
  const { admin } = ctx;
  const { error } = await admin.from('holidays').delete().eq('date', date);
  if (error) return { ok: false, error: error.message };
  // Back to a normal day (Fridays always stay holidays).
  if (!isFriday(date)) await admin.from('overtime_slips').update({ is_holiday: false }).eq('date', date);
  refresh();
  return { ok: true };
}

/** Add many holidays at once (from an uploaded CSV / Excel list). */
export async function importHolidays(list: { date: string; name: string }[]): Promise<Result & { added?: number }> {
  const ctx = await asAdmin();
  if ('error' in ctx) return { ok: false, error: ctx.error! };
  if (!Array.isArray(list) || !list.length || list.length > 500) return { ok: false, error: 'invalid' };
  const rows = list
    .filter((h) => h && typeof h.date === 'string' && isRealDate(h.date))
    .map((h) => ({ date: h.date, name: String(h.name ?? '').trim().slice(0, 80) }));
  if (rows.length !== list.length) return { ok: false, error: 'invalid' };
  const { admin } = ctx;
  const { error } = await admin.from('holidays').upsert(rows);
  if (error) return { ok: false, error: error.message };
  // Entries already made on those days become holiday overtime.
  await admin.from('overtime_slips').update({ is_holiday: true }).in('date', rows.map((r) => r.date));
  refresh();
  return { ok: true, added: rows.length };
}

/** Put several staff members under one LT at once (null = no LT). */
export async function setLtMany(targetIds: string[], ltId: string | null): Promise<Result> {
  const ctx = await asAdmin();
  if ('error' in ctx) return { ok: false, error: ctx.error! };
  const { admin } = ctx;
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!Array.isArray(targetIds) || !targetIds.length || targetIds.length > 500 || !targetIds.every((id) => uuid.test(id))) return { ok: false, error: 'invalid' };
  if (ltId !== null && !uuid.test(ltId)) return { ok: false, error: 'invalid' };
  if (ltId) {
    const { data } = await admin.from('user_roles').select('role').eq('user_id', ltId).maybeSingle();
    if (data?.role !== 'lt') return { ok: false, error: 'invalid' };
  }
  // An LT can't be their own LT.
  const ids = ltId ? targetIds.filter((id) => id !== ltId) : targetIds;
  const { error } = await admin.from('profiles').update({ lt_id: ltId }).in('id', ids);
  if (error) return { ok: false, error: missingLtColumn(error) ? 'noLtColumn' : error.message };
  refresh();
  return { ok: true };
}

/** Put a staff member under an LT (null = no LT). */
export async function setLt(targetId: string, ltId: string | null): Promise<Result> {
  const ctx = await asAdmin();
  if ('error' in ctx) return { ok: false, error: ctx.error! };
  const { admin } = ctx;
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!uuid.test(targetId) || (ltId !== null && (!uuid.test(ltId) || ltId === targetId))) return { ok: false, error: 'invalid' };
  if (ltId) {
    const { data } = await admin.from('user_roles').select('role').eq('user_id', ltId).maybeSingle();
    if (data?.role !== 'lt') return { ok: false, error: 'invalid' };
  }
  const { error } = await admin.from('profiles').update({ lt_id: ltId }).eq('id', targetId);
  if (error) return { ok: false, error: missingLtColumn(error) ? 'noLtColumn' : error.message };
  refresh();
  return { ok: true };
}

/**
 * Approve a whole sheet (16th – 15th) for everyone: from then on staff can't
 * add, change or send entries dated on it. `lock: false` undoes it.
 */
export async function setSheetApproved(periodId: string, lock: boolean): Promise<Result> {
  const ctx = await asAdmin();
  if ('error' in ctx) return { ok: false, error: ctx.error! };
  if (!isValidPeriodId(periodId)) return { ok: false, error: 'invalid' };
  // A sheet that hasn't started yet can't be approved.
  if (lock && getPeriodRange(periodId).start > todayInMaldives()) return { ok: false, error: 'invalid' };
  const { admin, userId } = ctx;
  const { error } = lock
    ? await admin.from('sheet_locks').upsert({ period_id: periodId, locked_by: userId, locked_at: new Date().toISOString() })
    : await admin.from('sheet_locks').delete().eq('period_id', periodId);
  if (error) return { ok: false, error: /sheet_locks/.test(error.message) ? 'runSql' : error.message };
  refresh();
  return { ok: true };
}
