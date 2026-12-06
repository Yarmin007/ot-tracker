import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { titleCase } from '@/lib/text';
import { hiddenFor } from '@/lib/testAccounts';

type Supabase = SupabaseClient;
export type Role = 'teacher' | 'lt' | 'admin';

/** Roles already looked up while drawing this page (the layout, header and page all ask). */
const rolesThisRequest = cache(() => new Map<string, Promise<Role>>());

/** The signed-in user's role (people can read only their own row). Looked up once per page. */
export function getRole(supabase: Supabase, userId: string | undefined | null): Promise<Role> {
  if (!userId) return Promise.resolve('teacher');
  const known = rolesThisRequest();
  let role = known.get(userId);
  if (!role) {
    role = Promise.resolve(supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle()).then(({ data }) =>
      data?.role === 'admin' || data?.role === 'lt' ? (data.role as Role) : 'teacher',
    );
    known.set(userId, role);
  }
  return role;
}

/** Dates (YYYY-MM-DD) the admin has set as school holidays. Empty if the table isn't there yet. */
export async function getHolidays(supabase: Supabase): Promise<{ date: string; name: string }[]> {
  const { data, error } = await supabase.from('holidays').select('date, name').order('date');
  return error ? [] : (data ?? []);
}

export type LtOption = { id: string; name: string; designation: string; avatarUrl: string | null };

/**
 * Everyone who is an LT, for "choose your LT" lists. Needs the service-role
 * client (people can't read others' roles). Test accounts are only listed for
 * other test accounts.
 */
export async function getLts(admin: Supabase, viewerId: string): Promise<LtOption[]> {
  const [{ data: roles }, hide] = await Promise.all([admin.from('user_roles').select('user_id').eq('role', 'lt'), hiddenFor(admin, viewerId)]);
  const ids = (roles ?? []).map((r) => r.user_id as string).filter((id) => !hide.has(id));
  if (!ids.length) return [];
  const { data: profiles } = await admin.from('profiles').select('id, full_name, designation, avatar_url').in('id', ids);
  return ids
    .map((id) => {
      const p = (profiles ?? []).find((x) => x.id === id);
      return { id, name: p?.full_name?.trim() || '', designation: titleCase(p?.designation), avatarUrl: p?.avatar_url ?? null };
    })
    .filter((l) => l.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** True when the database hasn't got the profiles.lt_id column yet (migration not run). */
export const missingLtColumn = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === 'PGRST204' || error.code === '42703') && /lt_id/.test(error.message ?? '');
