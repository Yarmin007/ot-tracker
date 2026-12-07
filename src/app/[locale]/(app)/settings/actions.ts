'use server';

import { revalidatePath } from 'next/cache';
import { titleCase } from '@/lib/text';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getLts, missingLtColumn } from '@/lib/roles';

export type ProfileResult = { ok: true; signatureNotSaved?: boolean } | { ok: false; error: string };

const MAX_SIGNATURE_LENGTH = 400_000; // ~300 KB PNG as a data URL

/** True when the database hasn't got the signature column yet (migration not run). */
const missingSignatureColumn = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === 'PGRST204' || error.code === '42703') && /signature/.test(error.message ?? '');

/** Save personal details (used by first-time onboarding and the Settings page). */
export async function saveProfile(formData: FormData): Promise<ProfileResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) return { ok: false, error: 'unauthorized' };

  const fullName = String(formData.get('fullName') ?? '').trim();
  const designation = titleCase(String(formData.get('designation') ?? ''));
  const cardNo = String(formData.get('cardNo') ?? '').trim();
  const salary = parseFloat(String(formData.get('salary') ?? ''));
  const signature = String(formData.get('signature') ?? '');
  const avatar = String(formData.get('avatar') ?? '');

  if (!fullName || !designation || !cardNo || !Number.isFinite(salary) || salary < 0) {
    return { ok: false, error: 'required' };
  }
  if (fullName.length > 120 || designation.length > 120 || cardNo.length > 40 || salary > 10_000_000) {
    return { ok: false, error: 'tooLong' };
  }
  // Profile picture: a small JPEG/PNG data URL from the picker (or an existing https URL).
  // (Google sign-in pictures are kept as their Google address.)
  const avatarOk =
    !avatar ||
    /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//.test(avatar) ||
    (/^data:image\/(jpeg|png);base64,/.test(avatar) && avatar.length <= MAX_SIGNATURE_LENGTH);
  if (!avatarOk) return { ok: false, error: 'badPicture' };
  if (signature && (!signature.startsWith('data:image/png;base64,') || signature.length > MAX_SIGNATURE_LENGTH)) {
    return { ok: false, error: 'badSignature' };
  }

  const fields: Record<string, unknown> = {
    full_name: fullName,
    designation,
    record_card_no: cardNo,
    basic_salary: salary,
    signature: signature || null,
    avatar_url: avatar || null,
    is_onboarded: true,
  };

  const save = async (values: Record<string, unknown>) => {
    // Update the existing row; insert one only if none exists yet.
    const { data: updated, error } = await supabase.from('profiles').update(values).eq('id', userId).select('id');
    if (error) return error;
    if (!updated || updated.length === 0) {
      const { error: insertError } = await supabase.from('profiles').insert({ id: userId, ...values });
      return insertError;
    }
    return null;
  };

  let error = await save(fields);
  let signatureNotSaved = false;
  if (missingSignatureColumn(error)) {
    const { signature: _omit, ...withoutSignature } = fields;
    void _omit;
    signatureNotSaved = !!signature;
    error = await save(withoutSignature);
  }
  if (error) {
    console.error('[saveProfile]', error.message);
    return { ok: false, error: 'saveFailed' };
  }

  // The chosen LT ("" = not chosen). Only someone who is an LT, and not yourself.
  // Staff choose only while they have none: after that, only the office changes it.
  const { data: now } = await supabase.from('profiles').select('lt_id').eq('id', userId).maybeSingle();
  if (formData.has('ltId') && !now?.lt_id) {
    const ltId = String(formData.get('ltId') ?? '');
    const admin = createAdminClient();
    const valid = !ltId || (ltId !== userId && !!admin && (await getLts(admin, userId)).some((l) => l.id === ltId));
    if (valid) {
      const { error: ltError } = await supabase.from('profiles').update({ lt_id: ltId || null }).eq('id', userId);
      if (ltError && !missingLtColumn(ltError)) return { ok: false, error: 'saveFailed' };
    }
  }

  revalidatePath('/[locale]', 'layout');
  return { ok: true, signatureNotSaved };
}
