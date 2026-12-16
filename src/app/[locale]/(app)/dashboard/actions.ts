'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { findOverlap, getPeriodId, isFriday, shortTime, slipBreakdown, todayInMaldives } from '@/lib/ot';
import { getLockedPeriods, onLockedSheet } from '@/lib/sheetLocks';

export type SlipActionResult =
  | { ok: true; periodId: string; holidayNotSaved?: boolean }
  | { ok: false; error: string; overlap?: { date: string; start: string; end: string } };

/** Verified user id from the session JWT (no extra Auth round trip with asymmetric keys). */
async function currentUserId() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

/** Longest "work done" text kept (the sheet's Details column fits far less anyway). */
const MAX_REASON = 300;
/** A real calendar date, YYYY-MM-DD (rejects e.g. 2026-02-31). */
const isRealDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
/** HH:MM or HH:MM:SS within a day. */
const isClock = (v: string) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v);

function readSlipForm(formData: FormData) {
  const date = String(formData.get('date') || '');
  const start = String(formData.get('start_time') || '');
  const end = String(formData.get('end_time') || '');
  const reason = String(formData.get('reason') || '').trim();
  // Holidays come from the date, not the form: every Friday, plus the
  // office's holiday list (added in applySchoolHoliday).
  const isHoliday = isFriday(date);

  if (!isRealDate(date) || !isClock(start) || !isClock(end) || !reason || reason.length > MAX_REASON) {
    return { error: 'invalid' as const };
  }
  if (start.slice(0, 5) === end.slice(0, 5)) return { error: 'sameTimes' as const };
  if (date > todayInMaldives()) return { error: 'invalid' as const };

  const { durationMinutes } = slipBreakdown({ date, start_time: start, end_time: end, is_holiday: isHoliday });
  return {
    row: {
      date,
      start_time: start,
      end_time: end,
      reason,
      // Session length in hours (the overtime split is derived from the times).
      total_hours: Math.round((durationMinutes / 60) * 100) / 100,
      is_holiday: isHoliday,
    },
  };
}

/**
 * A day the office set as a holiday is holiday overtime whatever the form says
 * (the recorded length doesn't change: it's the whole session either way).
 */
async function applySchoolHoliday(
  supabase: Awaited<ReturnType<typeof createClient>>,
  row: { date: string; is_holiday: boolean },
) {
  if (row.is_holiday) return;
  const { data } = await supabase.from('holidays').select('date').eq('date', row.date).maybeSingle();
  if (data) row.is_holiday = true;
}

/** True when the database hasn't got the is_holiday column yet (migration not run). */
const missingHolidayColumn = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === 'PGRST204' || error.code === '42703') && /is_holiday/.test(error.message ?? '');

/** Neighbouring days are included so past-midnight entries are checked too. */
async function overlapError(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  row: { date: string; start_time: string; end_time: string },
  excludeId?: string,
): Promise<SlipActionResult | null> {
  const shift = (days: number) => {
    const d = new Date(`${row.date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const { data } = await supabase
    .from('overtime_slips')
    .select('id, date, start_time, end_time')
    .eq('user_id', userId)
    .gte('date', shift(-1))
    .lte('date', shift(1));
  const clash = findOverlap(data ?? [], row, excludeId);
  return clash
    ? { ok: false, error: 'overlap', overlap: { date: clash.date, start: shortTime(clash.start_time), end: shortTime(clash.end_time) } }
    : null;
}

function done(date: string, holidayNotSaved: boolean): SlipActionResult {
  revalidatePath('/[locale]/(app)/dashboard', 'page');
  return { ok: true, periodId: getPeriodId(date), holidayNotSaved };
}

export async function createSlip(formData: FormData): Promise<SlipActionResult> {
  const { supabase, userId } = await currentUserId();
  if (!userId) redirect('/');
  const parsed = readSlipForm(formData);
  if ('error' in parsed) return { ok: false, error: parsed.error! };
  // Sheets the office has approved can't get new entries.
  if (onLockedSheet(parsed.row.date, await getLockedPeriods(supabase))) return { ok: false, error: 'sheetLocked' };
  await applySchoolHoliday(supabase, parsed.row);

  const clash = await overlapError(supabase, userId, parsed.row);
  if (clash) return clash;

  // Saved as a draft: the supervisor sees it once it's sent.
  const row = { ...parsed.row, user_id: userId, status: 'Draft' };
  let { error } = await supabase.from('overtime_slips').insert(row);
  let holidayNotSaved = false;
  if (missingHolidayColumn(error)) {
    const { is_holiday, ...withoutHoliday } = row;
    holidayNotSaved = is_holiday && !isFriday(row.date);
    ({ error } = await supabase.from('overtime_slips').insert(withoutHoliday));
  }
  if (error) return { ok: false, error: error.message };
  return done(row.date, holidayNotSaved);
}

export async function updateSlip(formData: FormData): Promise<SlipActionResult> {
  const { supabase, userId } = await currentUserId();
  if (!userId) redirect('/');
  const slipId = String(formData.get('slipId') || '');
  const parsed = readSlipForm(formData);
  if (!slipId) return { ok: false, error: 'invalid' };
  if ('error' in parsed) return { ok: false, error: parsed.error! };
  await applySchoolHoliday(supabase, parsed.row);

  const row = parsed.row;
  // Approved entries, and entries on (or moved onto) a sheet the office has approved, are kept as they are.
  const { data: old } = await supabase.from('overtime_slips').select('date, status').eq('id', slipId).eq('user_id', userId).maybeSingle();
  if (!old) return { ok: false, error: 'invalid' };
  if (old.status === 'Approved') return { ok: false, error: 'approved' };
  const locked = await getLockedPeriods(supabase);
  if (onLockedSheet(old.date, locked) || onLockedSheet(row.date, locked)) return { ok: false, error: 'sheetLocked' };
  const clash = await overlapError(supabase, userId, row, slipId);
  if (clash) return clash;

  const update = (values: Record<string, unknown>) =>
    supabase.from('overtime_slips').update(values).eq('id', slipId).eq('user_id', userId);

  let { error } = await update(row);
  let holidayNotSaved = false;
  if (missingHolidayColumn(error)) {
    const { is_holiday, ...withoutHoliday } = row;
    holidayNotSaved = is_holiday && !isFriday(row.date);
    ({ error } = await update(withoutHoliday));
  }
  if (error) return { ok: false, error: error.message };
  return done(row.date, holidayNotSaved);
}

export async function deleteSlip(slipId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase, userId } = await currentUserId();
  if (!userId) return { ok: false, error: 'unauthorized' };
  if (!slipId) return { ok: false, error: 'invalid' };
  const { data, error } = await supabase.from('overtime_slips').delete().eq('id', slipId).eq('user_id', userId).select('id');
  if (error) return { ok: false, error: error.message };
  // Nothing deleted: an approved entry (locked) or already gone.
  if (!data?.length) return { ok: false, error: 'locked' };
  revalidatePath('/[locale]/(app)/dashboard', 'page');
  return { ok: true };
}

/**
 * Send all your drafts (except on sheets the office has approved) to your supervisor. Needs a supervisor chosen in
 * Settings. Written with the server key, only for the caller's own drafts.
 */
export async function sendForApproval(): Promise<{ ok: true; sent: number } | { ok: false; error: string }> {
  const { supabase, userId } = await currentUserId();
  if (!userId) return { ok: false, error: 'unauthorized' };
  const { data: me } = await supabase.from('profiles').select('lt_id').eq('id', userId).maybeSingle();
  if (!me?.lt_id) return { ok: false, error: 'noSupervisor' };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: 'noServiceKey' };
  // Not on sheets the office has approved: those can't be sent any more.
  const locked = await getLockedPeriods(supabase);
  const { data: drafts, error: readError } = await admin.from('overtime_slips').select('id, date').eq('user_id', userId).eq('status', 'Draft');
  if (readError) return { ok: false, error: readError.message };
  const ids = (drafts ?? []).filter((d) => !onLockedSheet(d.date, locked)).map((d) => d.id as string);
  let sent = 0;
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await admin
      .from('overtime_slips')
      .update({ status: 'Pending', approved_by: null, approved_at: null })
      .in('id', ids.slice(i, i + 150))
      .eq('user_id', userId)
      .eq('status', 'Draft')
      .select('id');
    if (error) return { ok: false, error: error.message };
    sent += data?.length ?? 0;
  }
  revalidatePath('/[locale]', 'layout');
  return { ok: true, sent };
}

export async function signOut(formData: FormData) {
  const locale = formData.get('locale') === 'en' ? 'en' : 'dv';
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(`/${locale}/login`);
}
