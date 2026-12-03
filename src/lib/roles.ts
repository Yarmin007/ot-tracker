import type { SupabaseClient } from '@supabase/supabase-js';

type Supabase = SupabaseClient;
export type Role = 'teacher' | 'lt' | 'admin';

/** The signed-in user's role (people can read only their own row). */
export async function getRole(supabase: Supabase, userId: string | undefined | null): Promise<Role> {
  if (!userId) return 'teacher';
  const { data } = await supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle();
  return data?.role === 'admin' || data?.role === 'lt' ? data.role : 'teacher';
}

/** Dates (YYYY-MM-DD) the admin has set as school holidays. Empty if the table isn't there yet. */
export async function getHolidays(supabase: Supabase): Promise<{ date: string; name: string }[]> {
  const { data, error } = await supabase.from('holidays').select('date, name').order('date');
  return error ? [] : (data ?? []);
}
