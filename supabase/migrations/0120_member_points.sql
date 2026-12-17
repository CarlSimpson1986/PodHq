-- 0120_member_points.sql (2026-12-14)
--
-- Rewards, phase 3 part 1: members earn points (scoping doc "My Fit Pod —
-- Challenges, Rewards & Community: Scoping", decisions of 14 December).
-- Points are spent at booking, like Nectar points at a till; that half
-- comes in a later migration.
--
-- Every row is written by the server only, worked out from records the
-- app already keeps (successful door unlocks, challenge results). Nothing
-- a member's phone sends can award points.
--
-- Run in the Supabase SQL editor. Safe to re-run.

-- ---------------------------------------------------------------------
-- points_ledger: append-only, like credits. Balance = sum(points).
-- source_key says what a row was paid for, and the unique index stops
-- the same thing paying twice even if two award runs overlap:
--   visit               '2026-12-14'      (London date, one per day)
--   streak              '2026-12-07'      (Monday of the 4th week)
--   challenge_complete  'challenge:12'
--   challenge_podium    'challenge:12'
--   adjustment          'adjustment:<uuid>' (staff, audited in podHq)
-- ---------------------------------------------------------------------
create table if not exists public.points_ledger (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.members(id) on delete cascade,
  points integer not null check (points <> 0 and points between -10000 and 10000),
  reason text not null check (reason in ('visit', 'streak', 'challenge_complete', 'challenge_podium', 'adjustment')),
  source_key text not null,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists points_ledger_once_idx on public.points_ledger (member_id, reason, source_key);
create index if not exists points_ledger_member_idx on public.points_ledger (member_id, created_at desc);

alter table public.points_ledger enable row level security;
-- No policies: service-role only, read and written through server routes.

-- ---------------------------------------------------------------------
-- Per-gym opt-out (Carl: each gym can opt out, though it's not advised).
-- No row = rewards on. A gym's members earn nothing while it's off.
-- ---------------------------------------------------------------------
create table if not exists public.gym_rewards_settings (
  gym text primary key,
  rewards_enabled boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.gym_rewards_settings enable row level security;

-- ---------------------------------------------------------------------
-- Staff and owners use normal member accounts topped up with credits, so
-- a member account can't always be matched to a podHq login. This flag
-- lets staff switch a member account out of points by hand; accounts
-- whose login is also a podHq login are excluded automatically in code.
-- ---------------------------------------------------------------------
alter table public.members add column if not exists rewards_excluded boolean not null default false;

-- Sanity check: expect two rows, both with rowsecurity = true.
select tablename, rowsecurity from pg_tables
where schemaname = 'public' and tablename in ('points_ledger', 'gym_rewards_settings');
