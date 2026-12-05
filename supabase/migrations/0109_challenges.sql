-- Challenges, Phase 1 (2026-12-05): official "most sessions" challenges.
-- Created in podHq (/challenges) by an owner for their own gym or by an
-- admin for any gym or network-wide; joined in podhq-client.
--
-- Progress is NOT stored here. It is counted at read time from
-- pod_access_events (successful door unlocks, at most one per UK day,
-- between starts_on and ends_on inclusive), the same verified signal the
-- leaderboard uses, so nothing a member types can inflate it.
--
-- No CHECK constraints with string literals (Supabase's SQL Editor has
-- mangled those on paste twice, see 0038's comment); numeric checks only.

create table public.challenges (
  id bigint generated always as identity primary key,
  title text not null,
  description text,
  -- null = network-wide (every gym); otherwise one exact gym name string.
  gym text,
  -- Only 'sessions' exists in Phase 1. Validated in TypeScript, not here.
  metric text not null default 'sessions',
  target integer not null check (target >= 1 and target <= 366),
  -- Calendar dates in Europe/London, inclusive at both ends.
  starts_on date not null,
  ends_on date not null,
  created_by uuid references auth.users(id) on delete set null,
  -- Set when staff end a challenge early; null while it runs to ends_on.
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (char_length(title) between 3 and 80)
);

create index challenges_gym_ends_on_idx on public.challenges (gym, ends_on);

create table public.challenge_participants (
  challenge_id bigint not null references public.challenges(id) on delete cascade,
  member_id bigint not null references public.members(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, member_id)
);

create index challenge_participants_member_idx on public.challenge_participants (member_id);

alter table public.challenges enable row level security;
alter table public.challenge_participants enable row level security;
-- No policies: service-role only, same pattern as pod_resources and
-- gym_kisi_mapping. Both apps read and write through server routes.

-- Sanity check: expect two rows, both with rowsecurity = true.
select tablename, rowsecurity
from pg_tables
where schemaname = 'public' and tablename in ('challenges', 'challenge_participants');
