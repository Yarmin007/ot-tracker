-- Sheets are locked by the office, not by the calendar.
--
--  1. Sheets stay open after the 15th: staff can still add, change and send
--     entries dated on an earlier sheet.
--  2. An entry the supervisor approved can't be changed by staff (before, a
--     change quietly turned it back into a draft).
--  3. The office approves a whole sheet (16th – 15th) for everyone. From then
--     on staff can't add, change or send entries dated on it; they can still
--     delete entries that weren't approved. The office can undo it.
--
-- The server (supervisor approvals, office screens) is not limited by these.
-- Replaces the "closed sheet" rule from 20261207000000_lock_closed_sheets.sql.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- 3. Approved sheets ---------------------------------------------------------
-- period_id is the sheet's month as the app names it: "2026-12" = 16 Nov – 15 Dec 2026.
create table if not exists public.sheet_locks (
  period_id text primary key check (period_id ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  locked_at timestamptz not null default now(),
  locked_by uuid references auth.users (id) on delete set null
);
alter table public.sheet_locks enable row level security;
-- Everyone signed in can see which sheets are approved; only the server
-- (office screens) can approve or undo.
drop policy if exists "sheet locks: read" on public.sheet_locks;
create policy "sheet locks: read" on public.sheet_locks for select to authenticated using (true);

-- The sheet a date is on: the 16th onwards belongs to next month's sheet.
create or replace function public.sheet_of(d date)
returns text
language sql
immutable
as $$
  select to_char(case when extract(day from d) >= 16 then d + interval '1 month' else d end, 'YYYY-MM');
$$;

create or replace function public.sheet_locked(d date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.sheet_locks where period_id = public.sheet_of(d));
$$;

-- 1 + 2 + 3. -----------------------------------------------------------------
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

  -- Approved sheets can't get new entries, and their entries can't be changed or sent.
  if public.sheet_locked(new.date) or (tg_op = 'UPDATE' and public.sheet_locked(old.date)) then
    raise exception 'sheet approved' using errcode = 'P0001', hint = 'sheetLocked';
  end if;

  if tg_op = 'INSERT' then
    new.status := 'Draft';
    new.approved_by := null;
    new.approved_at := null;
    return new;
  end if;

  if (new.date, new.start_time, new.end_time, new.reason, new.is_holiday)
     is distinct from (old.date, old.start_time, old.end_time, old.reason, old.is_holiday) then
    -- Approved by the supervisor: kept as it is.
    if old.status = 'Approved' then
      raise exception 'entry approved' using errcode = 'P0001', hint = 'approved';
    end if;
    -- Changed: a sent-back entry has to be sent again; a waiting one stays waiting.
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
