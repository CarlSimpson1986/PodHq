-- 0124_visit_rewards.sql (2026-12-17)
--
-- Rewards, revised plan (Carl, 15 December): no points. Every 10 visits
-- automatically adds one free session credit at the member's home gym,
-- then the card starts again. Challenges stay leaderboard-only.
--
-- Builds on 0120: points_ledger keeps one 'visit' row per member per
-- London day (written by podhq-client's /api/rewards/award cron), and
-- the gym opt-out / rewards_excluded switches still decide who earns.
-- The free session is a normal pod credit (Carl, 17 December: same rules
-- as a bought credit, so a pay-as-you-go member can use it at any gym),
-- recorded with its own reason so reports can tell it apart.
--
-- (0123 was used for a Croydon change that was dropped before being
-- applied, hence 0124.)
--
-- Run in the Supabase SQL editor. Safe to re-run.

alter table public.credits
  drop constraint if exists credits_reason_check;

alter table public.credits
  add constraint credits_reason_check
  check (reason in ('manual_grant', 'booking_used', 'booking_refund', 'purchase', 'membership', 'gift_voucher', 'refund', 'visit_reward'));

-- Pays any free sessions a member is owed: one per full 10 visits,
-- minus those already paid. Counting and inserting under one lock per
-- member means two overlapping runs can never pay twice, and a missed
-- run is simply caught up by the next. Returns how many were added.
create or replace function public.grant_visit_rewards(p_member_id bigint, p_visits_per_reward integer)
returns integer
language plpgsql
as $$
declare
  v_visits integer;
  v_paid integer;
  v_owed integer;
begin
  if p_visits_per_reward is null or p_visits_per_reward < 1 then
    raise exception 'invalid_visits_per_reward';
  end if;

  perform pg_advisory_xact_lock(hashtext('visit_rewards:' || p_member_id::text));

  select count(*) into v_visits
  from public.points_ledger
  where member_id = p_member_id and reason = 'visit';

  select count(*) into v_paid
  from public.credits
  where member_id = p_member_id and reason = 'visit_reward' and amount > 0;

  v_owed := (v_visits / p_visits_per_reward) - v_paid;
  if v_owed <= 0 then
    return 0;
  end if;

  insert into public.credits (member_id, amount, reason, credit_type)
  select p_member_id, 1, 'visit_reward', 'pod'
  from generate_series(1, v_owed);

  return v_owed;
end;
$$;

-- Server only (the award cron uses the service role). Same lock-down as
-- 0104: never callable by anon or signed-in users.
revoke all on function public.grant_visit_rewards(bigint, integer) from public, anon, authenticated;
grant execute on function public.grant_visit_rewards(bigint, integer) to service_role;

-- Sanity check: expect visit_reward in the list.
select pg_get_constraintdef(oid) from pg_constraint where conname = 'credits_reason_check';
