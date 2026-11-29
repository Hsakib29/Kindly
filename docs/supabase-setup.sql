-- Kindly access allowlist (Supabase).
-- Run this once in the Supabase SQL Editor. Do not add an INSERT policy
-- for users — you manage rows yourself from the dashboard.

create table if not exists public.kindly_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.kindly_access enable row level security;

-- Each signed-in user can read only their own row.
drop policy if exists "users read own access" on public.kindly_access;
create policy "users read own access"
  on public.kindly_access
  for select
  using (auth.uid() = user_id);

-- Auto-create an active (revoked = false) row on first sign-up.
create or replace function public.kindly_access_on_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.kindly_access (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists kindly_access_on_signup on auth.users;
create trigger kindly_access_on_signup
  after insert on auth.users
  for each row execute function public.kindly_access_on_signup();
