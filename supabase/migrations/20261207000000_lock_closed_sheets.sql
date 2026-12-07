-- 1. Closed sheets are kept as they are.
--    A sheet runs from the 16th to the 15th and is handed in on the 15th.
--    From the 16th, staff can't add, change or send entries dated on an
--    earlier sheet (they can still delete ones that weren't approved).
-- 2. Once a supervisor is set, only the office changes it.
--    Staff can choose one only while they have none.
--
-- The server (supervisor approvals, office screens) is not limited by these.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- First day of today's sheet (Maldives time). Earlier dates are on closed sheets.
create or replace function public.open_from()
returns date
language sql
stable
as $$
  select case
    when extract(day from t) >= 16 then make_date(extract(year from t)::int, extract(month from t)::int, 16)
    else (make_date(extract(year from t)::int, extract(month from t)::int, 16) - interval '1 month')::date
  end
  from (select (now() at time zone 'Indian/Maldives')::date as t) x;
$$;

-- 1. -------------------------------------------------------------------------
create or replace function public.guard_slip_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  -- Closed sheets can't get new entries, and their entries can't be changed or sent.
  if new.date < public.open_from() or (tg_op = 'UPDATE' and old.date < public.open_from()) then
    raise exception 'closed sheet' using errcode = 'P0001', hint = 'closed';
  end if;

  if tg_op = 'INSERT' then
    new.status := 'Draft';
    new.approved_by := null;
    new.approved_at := null;
    return new;
  end if;

  if (new.date, new.start_time, new.end_time, new.reason, new.is_holiday)
     is distinct from (old.date, old.start_time, old.end_time, old.reason, old.is_holiday) then
    -- Changed: a checked entry has to be sent again; a waiting one stays waiting.
    new.status := case when old.status = 'Pending' then 'Pending' else 'Draft' end;
    new.approved_by := null;
    new.approved_at := null;
  elsif (old.status = 'Draft' and new.status = 'Pending')
     or (old.status = 'Pending' and new.status = 'Draft') then
    -- Sending, or taking back before it's checked.
    new.approved_by := null;
    new.approved_at := null;
  else
    new.status := old.status;
    new.approved_by := old.approved_by;
    new.approved_at := old.approved_at;
  end if;
  return new;
end;
$$;

-- 2. -------------------------------------------------------------------------
create or replace function public.guard_own_lt()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() = new.id
     and old.lt_id is not null and new.lt_id is distinct from old.lt_id then
    raise exception 'only the office can change your supervisor' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_own_lt on public.profiles;
create trigger profiles_guard_own_lt
  before update of lt_id on public.profiles
  for each row execute function public.guard_own_lt();
