-- 2026-12-13: let a member choose harder exercises (podhq-client).
--
-- Exercises above a member's experience level are left out of their
-- workouts (MIN_LEVEL_BY_KEY in podhq-client). Carl: members still need a
-- way to pick harder work themselves, by category and for a single workout.
--
-- coach_profiles.unlocked_exercise_categories: the categories a member has
--   ticked on their Coach profile, e.g. {barbell,kettlebell}. Unlocks that
--   category's intermediate exercises only; advanced ones still need an
--   advanced experience level. Empty for everyone to start.
-- workout_sessions.harder: the member switched on "Include harder
--   exercises" for this one workout. Kept on the session so its swap list
--   matches what it was built with.
--
-- No member data beyond workout preferences. Plain text array, no CHECK
-- constraint, same convention as 0049/0118. RLS is already enabled on both
-- tables.
--
-- Run before deploying podhq-client. Safe to re-run.

alter table public.coach_profiles
  add column if not exists unlocked_exercise_categories text[] not null default '{}';

alter table public.workout_sessions
  add column if not exists harder boolean not null default false;
