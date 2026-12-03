-- Which entries are holiday overtime is decided by the date only:
--   every Friday, plus the days on the school's holiday list (Settings).
-- Nobody marks an entry as a holiday by hand any more.
--
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

create or replace function public.set_slip_holiday()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.is_holiday := extract(isodow from new.date) = 5
    or exists (select 1 from public.holidays h where h.date = new.date);
  return new;
end;
$$;

-- Named so it runs before overtime_slips_guard_status (triggers run in name order).
drop trigger if exists overtime_slips_a_holiday on public.overtime_slips;
create trigger overtime_slips_a_holiday
  before insert or update on public.overtime_slips
  for each row execute function public.set_slip_holiday();

-- Put existing entries right (entries marked by hand on other days, and
-- Fridays / listed days that weren't marked).
update public.overtime_slips s
set is_holiday = (extract(isodow from s.date) = 5 or exists (select 1 from public.holidays h where h.date = s.date))
where s.is_holiday is distinct from (extract(isodow from s.date) = 5 or exists (select 1 from public.holidays h where h.date = s.date));
