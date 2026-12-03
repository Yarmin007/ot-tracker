-- Lock down overtime entries and profiles before approvals go live.
--
--  1. People can read and change ONLY their own entries and profile. Any older
--     rules made in the dashboard are replaced, so nothing wider stays behind.
--     (The office screens read everyone's data with the server key, not these.)
--  2. Nobody can approve their own overtime: from the app's public key, a new
--     entry is always "Pending", and status / approver can't be changed.
--  3. Editing an approved entry's date, times or details sends it back to
--     "Pending" (it has to be approved again).
--  4. Approved entries can't be deleted by their owner.
--  5. Records who approved an entry and when (approved_by, approved_at).
--
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

alter table public.overtime_slips
  add column if not exists approved_by uuid references auth.users (id) on delete set null,
  add column if not exists approved_at timestamptz;

-- 1. Own rows only -----------------------------------------------------------
do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('overtime_slips', 'profiles')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end;
$$;

alter table public.overtime_slips enable row level security;
alter table public.profiles enable row level security;

create policy "own entries: select" on public.overtime_slips
  for select using (auth.uid() = user_id);
create policy "own entries: insert" on public.overtime_slips
  for insert with check (auth.uid() = user_id);
create policy "own entries: update" on public.overtime_slips
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- Approved entries are part of the pay record: they can't be deleted.
create policy "own entries: delete" on public.overtime_slips
  for delete using (auth.uid() = user_id and coalesce(status, 'Pending') <> 'Approved');

create policy "own profile: select" on public.profiles
  for select using (auth.uid() = id);
create policy "own profile: insert" on public.profiles
  for insert with check (auth.uid() = id);
create policy "own profile: update" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- 2 + 3. Status can only be set by the server ---------------------------------
-- auth.uid() is empty for the server key (approvals, office screens) and the
-- SQL editor: those are trusted. Everyone signed in through the app is not.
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

  if tg_op = 'INSERT' then
    new.status := 'Pending';
    new.approved_by := null;
    new.approved_at := null;
    return new;
  end if;

  if (new.date, new.start_time, new.end_time, new.reason, new.is_holiday)
     is distinct from (old.date, old.start_time, old.end_time, old.reason, old.is_holiday) then
    -- Changed after it was checked: it has to be approved again.
    new.status := 'Pending';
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

drop trigger if exists overtime_slips_guard_status on public.overtime_slips;
create trigger overtime_slips_guard_status
  before insert or update on public.overtime_slips
  for each row execute function public.guard_slip_status();
