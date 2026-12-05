-- Staff send their overtime to their supervisor; until then it's a draft.
--
--  Draft    = saved, not sent yet (only the owner sees it)
--  Pending  = sent, waiting for the supervisor
--  Approved = checked by the supervisor
--  Rejected = sent back by the supervisor (editing it makes it a draft again)
--
--  1. Allows the new "Draft" status.
--  2. New entries are drafts. Staff can send a draft (Draft -> Pending) and
--     take back a sent one the supervisor hasn't checked (Pending -> Draft),
--     but can never approve. Editing a checked entry makes it a draft again;
--     editing one that's still waiting keeps it waiting.
--  3. Entries made before this change were never sent: they become drafts.
--
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- 1. -------------------------------------------------------------------------
alter table public.overtime_slips drop constraint if exists overtime_slips_status_check;
alter table public.overtime_slips
  add constraint overtime_slips_status_check
  check (status in ('Draft', 'Pending', 'Approved', 'Rejected'));
alter table public.overtime_slips alter column status set default 'Draft';

-- 2. -------------------------------------------------------------------------
-- auth.uid() is empty for the server key (supervisor approvals, office
-- screens) and the SQL editor: those are trusted. App users are not.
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

-- 3. -------------------------------------------------------------------------
update public.overtime_slips set status = 'Draft' where status is null or status = 'Pending';
