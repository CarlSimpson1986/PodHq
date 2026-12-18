-- 0125_trusted_devices.sql (2026-12-18)
--
-- "Trust this device for 30 days" on podHQ's MFA screen, admin only. A
-- trusted browser holds a random token in an httpOnly cookie; only its
-- SHA-256 hash is stored here. Trust skips the code at login, nothing
-- else: src/lib/auth/require-mfa-code.ts still asks before keys, refunds
-- and account changes.
--
-- factor_id ties trust to the authenticator it was granted with, so an
-- MFA reset cancels it. The trigger cancels it on any password change,
-- whichever app or dashboard made it.
--
-- Run in the Supabase SQL editor. Safe to re-run. The app works without
-- it (it just keeps asking for a code).

create table if not exists public.trusted_devices (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  factor_id uuid not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists trusted_devices_user_idx on public.trusted_devices (user_id);

-- Service role only: no policies on purpose.
alter table public.trusted_devices enable row level security;
revoke all on public.trusted_devices from anon, authenticated;

create or replace function public.clear_trusted_devices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.trusted_devices where user_id = new.id;
  return new;
end;
$$;

revoke all on function public.clear_trusted_devices() from public, anon, authenticated;

drop trigger if exists clear_trusted_devices_on_password_change on auth.users;
create trigger clear_trusted_devices_on_password_change
  after update of encrypted_password on auth.users
  for each row
  when (old.encrypted_password is distinct from new.encrypted_password)
  execute function public.clear_trusted_devices();

-- Sanity check: expect one row, relrowsecurity = true.
select relname, relrowsecurity from pg_class where oid = 'public.trusted_devices'::regclass;
