-- Run in Supabase SQL Editor. Safe to re-run. Do not edit by hand without updating this file.

-- a. Access allowlist table: one row per user, with email and revoked flag.
create table if not exists public.kindly_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

-- b. Enable row-level security.
alter table public.kindly_access enable row level security;

-- c. Authenticated users may only SELECT their own row (enforced by RLS);
--    strip any other table privileges. Both statements are safe to re-run.
grant select on public.kindly_access to authenticated;
revoke truncate, references, trigger on public.kindly_access from authenticated;

-- e. Each signed-in user can read only their own row.
drop policy if exists "users read own access" on public.kindly_access;
create policy "users read own access"
  on public.kindly_access
  for select
  to authenticated
  using (auth.uid() = user_id);

-- f. Auto-create an approved (revoked = false) row on sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.kindly_access (user_id, email, revoked)
  values (new.id, new.email, false)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- g. Fire the function after each new auth.users row.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
