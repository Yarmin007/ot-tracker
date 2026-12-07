-- The same checks the app makes, inside the database, so they hold even for
-- someone using their login outside the app.
--
-- Entries (people signed in through the app; the server isn't limited):
--   * no dates in the future
--   * no entries that overlap another of their own (past-midnight ones too)
-- Entries (everyone):
--   * "what did you work on" is filled in, at most 300 letters
--   * start and end times differ
-- Profiles (everyone):
--   * sensible lengths for name, designation, card number; salary 0 – 10,000,000
--   * signature: a PNG picture up to ~300 KB
--   * profile picture: one from the app's picture picker (up to ~300 KB) or Google's
--
-- Existing rows aren't re-checked ("not valid"); they already pass.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- Entries --------------------------------------------------------------------
alter table public.overtime_slips drop constraint if exists slips_reason_ok;
alter table public.overtime_slips
  add constraint slips_reason_ok check (char_length(btrim(coalesce(reason, ''))) between 1 and 300) not valid;

alter table public.overtime_slips drop constraint if exists slips_times_differ;
alter table public.overtime_slips
  add constraint slips_times_differ check (start_time <> end_time) not valid;

create or replace function public.check_slip()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s timestamp;
  e timestamp;
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.date, new.start_time, new.end_time) is not distinct from (old.date, old.start_time, old.end_time) then
    return new; -- times unchanged (e.g. sending it)
  end if;

  if new.date > (now() at time zone 'Indian/Maldives')::date then
    raise exception 'future date' using errcode = 'P0001';
  end if;

  -- Ends at or before it starts: it runs past midnight.
  s := new.date + new.start_time;
  e := new.date + new.end_time;
  if e <= s then
    e := e + interval '1 day';
  end if;
  if exists (
    select 1 from public.overtime_slips o
    where o.user_id = new.user_id
      and o.id <> new.id
      and o.date between new.date - 1 and new.date + 1
      and tsrange(o.date + o.start_time,
                  case when o.end_time <= o.start_time then o.date + o.end_time + interval '1 day' else o.date + o.end_time end)
          && tsrange(s, e)
  ) then
    raise exception 'overlap' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists overtime_slips_check on public.overtime_slips;
create trigger overtime_slips_check
  before insert or update on public.overtime_slips
  for each row execute function public.check_slip();

-- Profiles -------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_values_ok;
alter table public.profiles
  add constraint profiles_values_ok check (
    char_length(coalesce(full_name, '')) <= 120
    and char_length(coalesce(designation, '')) <= 120
    and char_length(coalesce(record_card_no, '')) <= 40
    and (basic_salary is null or basic_salary between 0 and 10000000)
    and (signature is null or (char_length(signature) <= 400000 and signature like 'data:image/png;base64,%'))
    and (avatar_url is null or (
      char_length(avatar_url) <= 400000
      and (avatar_url ~ '^data:image/(jpeg|png);base64,' or avatar_url ~ '^https://[a-z0-9.-]+\.googleusercontent\.com/')
    ))
  ) not valid;
