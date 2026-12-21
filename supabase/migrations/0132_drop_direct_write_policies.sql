-- 0132_drop_direct_write_policies.sql (2026-12-21)
--
-- Security check: these rules let a signed-in login write rows straight
-- through Supabase's own API, skipping the apps. insert_own_bookings was
-- the one that mattered: a booking added that way spends no credit, and a
-- booking opens the door. It needed the project's anon key, which neither
-- app gives to browsers, so this is a second lock, not a live hole.
--
-- Neither app uses them. Both write with the service role, which ignores
-- these rules. Reading your own rows is unchanged.
--
-- Run in the Supabase SQL editor. Safe to re-run.

drop policy if exists insert_own_bookings on public.bookings;
drop policy if exists "insert own gym ad_spend" on public.ad_spend;
drop policy if exists insert_own_gym_outgoings on public.gym_outgoings;
drop policy if exists delete_own_gym_outgoings on public.gym_outgoings;
drop policy if exists insert_own_gym_outgoing_transactions on public.gym_outgoing_transactions;
drop policy if exists insert_own_gym_leads on public.leads;
drop policy if exists insert_own_gym_other_income on public.gym_other_income;
drop policy if exists delete_own_gym_other_income on public.gym_other_income;

-- Sanity check, reads settings only, no member data. Lists any table
-- without row security and any rule that still allows writing. Should
-- return no rows.
select 'no row security' as problem, tablename::text as table_name, null::text as rule
from pg_tables where schemaname = 'public' and not rowsecurity
union all
select 'direct writes allowed', tablename::text, policyname::text
from pg_policies where schemaname = 'public' and cmd <> 'SELECT';
