import type { SupabaseClient } from '@supabase/supabase-js';
import { getPeriodId } from '@/lib/ot';

export type SheetLock = { periodId: string; lockedAt: string };

/**
 * Sheets the office has approved: staff can't add, change or send entries on
 * them. Empty if the "sheet approval" database update hasn't been run yet.
 */
export async function getSheetLocks(supabase: SupabaseClient): Promise<SheetLock[]> {
  const { data, error } = await supabase.from('sheet_locks').select('period_id, locked_at');
  if (error) return [];
  return ((data ?? []) as { period_id: string; locked_at: string }[]).map((r) => ({ periodId: r.period_id, lockedAt: r.locked_at }));
}

export async function getLockedPeriods(supabase: SupabaseClient): Promise<string[]> {
  return (await getSheetLocks(supabase)).map((l) => l.periodId);
}

/** True when the date is on a sheet the office has approved. */
export const onLockedSheet = (date: string, locked: readonly string[]) => locked.includes(getPeriodId(date));
