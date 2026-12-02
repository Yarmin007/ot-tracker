-- Who has extra powers in the app. Everyone without a row is a teacher.
--   lt    = leading teacher (approves their teachers' OT)
--   admin = office (sees all approved OT, manages roles)
-- Kept apart from profiles (which people edit themselves) so nobody can
-- give themselves a role. Only the server (service-role key) writes here.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('lt', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

-- People can see their own role, nothing else.
drop policy if exists "read own role" on public.user_roles;
create policy "read own role" on public.user_roles
  for select using (auth.uid() = user_id);

-- For later rules ("admins can read every slip", ...).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin');
$$;
