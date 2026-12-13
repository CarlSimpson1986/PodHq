-- Found 2026-12-13 (launch-readiness audit): podhq-client's signup and
-- account-deletion-request routes found an existing auth user with
-- auth.admin.listUsers({ perPage: 1000 }) + find(), i.e. only ever the
-- first 1000 users in this shared project (all gyms' members + podHQ
-- staff). Past that, an existing email was missed: signup fell through to
-- signUp(), which silently no-ops for an existing email, so the person got
-- no account and no email. supabase-js has no get-user-by-email admin call,
-- so this does the exact lookup in SQL.
--
-- security definer (auth.users isn't readable through PostgREST) and so
-- service_role only: from the public key it would let anyone test whether
-- an email has an account. Same revoke pattern as 0104.
--
-- Emails are compared lower-cased; both callers already lower-case input
-- (validation/auth.ts, validation/account.ts) and Supabase stores them
-- lower-case.
--
-- Safe to re-run.

create or replace function public.get_auth_user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id
  from auth.users
  where lower(email) = lower(p_email)
  order by created_at
  limit 1;
$$;

revoke execute on function public.get_auth_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.get_auth_user_id_by_email(text) to service_role;
