'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRole, type Role } from '@/lib/roles';
import { isFriday } from '@/lib/ot';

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
