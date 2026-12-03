-- School holidays set by the admin. Entries on these dates count as holiday
-- overtime (like Fridays). Everyone signed in can read them; only the server
-- (service-role key, after checking the admin) writes.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
create table if not exists public.holidays (
  date date primary key,
  name text not null default '',
  created_at timestamptz not null default now()
);

alter table public.holidays enable row level security;

drop policy if exists "signed in can read holidays" on public.holidays;
create policy "signed in can read holidays" on public.holidays
  for select to authenticated using (true);
