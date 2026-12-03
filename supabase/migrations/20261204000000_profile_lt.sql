-- Each teacher's LT (leading teacher): who checks their overtime.
-- Teachers pick their LT in Settings; the admin can also set it.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
alter table public.profiles
  add column if not exists lt_id uuid references auth.users (id) on delete set null;

create index if not exists profiles_lt_id_idx on public.profiles (lt_id);

-- Only someone who really is an LT (and not yourself) can be chosen.
create or replace function public.check_profile_lt()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lt_id is not null and (
    new.lt_id = new.id
    or not exists (select 1 from public.user_roles where user_id = new.lt_id and role = 'lt')
  ) then
    raise exception 'lt_id must be an LT';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_check_lt on public.profiles;
create trigger profiles_check_lt
  before insert or update of lt_id on public.profiles
  for each row execute function public.check_profile_lt();
