'use server';

import { createHash } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRole } from '@/lib/roles';

/**
 * A short fingerprint of what the signed-in person's screens show: their own
 * entries' statuses, and for a supervisor, the entries waiting for them.
 * The browser asks for it now and then and reloads only when it changes.
 */
export async function liveStamp(): Promise<string> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub as string | undefined;
  if (!me) return '';

  const parts: string[] = [];
  const { data: mine } = await supabase.from('overtime_slips').select('id, status').eq('user_id', me);
  for (const s of mine ?? []) parts.push(`${s.id}:${s.status}`);

  if ((await getRole(supabase, me)) === 'lt') {
    const admin = createAdminClient();
    if (admin) {
      const { data: team } = await admin.from('profiles').select('id').eq('lt_id', me);
      const ids = (team ?? []).map((p) => p.id as string).filter((id) => id !== me);
      parts.push(`team:${ids.sort().join(',')}`);
      if (ids.length) {
        const { data: waiting } = await admin.from('overtime_slips').select('id, status').in('user_id', ids).neq('status', 'Draft');
        for (const s of waiting ?? []) parts.push(`t${s.id}:${s.status}`);
      }
    }
  }
  return createHash('sha1').update(parts.sort().join('|')).digest('hex').slice(0, 16);
}
