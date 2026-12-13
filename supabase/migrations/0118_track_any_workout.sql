-- 2026-12-13: "Track any workout" + bodyweight progression (podhq-client).
--
-- Members can now start a Pod Coach workout without a booking, e.g. at
-- home or in a park. Those sessions get their own A/B/C rotation (the
-- "home" track), so a home day never uses up a gym day's letter. Both
-- tracks still count toward consistency, check-ins and the weekly target,
-- which already read every workout_sessions row for the member.
--
-- coach_profiles.home_equipment: the kit the member said they have away
--   from the pod, e.g. {pull_up_bar,dumbbells}. Null means never asked;
--   an empty array means bodyweight only (strict, unlike an unconfigured
--   pod_resources row, where empty means the full catalogue).
-- workout_sessions.location: 'pod' (booked session, the default for every
--   existing row) or 'elsewhere' (no booking, no resource).
-- workout_templates.track: 'pod' or 'home'. The unique key gains track so
--   a member can hold one A/B/C set per track per phase.
-- workout_sets.duration_actual_seconds: seconds actually held for a timed
--   set (plank, dead hang, wall sit), next to reps_actual for rep sets.
-- workout_exercises.suggested_exercise_key: a harder or easier version of
--   a bodyweight move the app suggests switching to (a level-up or
--   step-down), shown with its reason; null for almost every row.
--
-- No member data beyond what these tables already hold: an equipment list
-- and workout numbers. Plain text, no CHECK constraints, same convention
-- as 0049. RLS is already enabled on every table touched here.
--
-- Run before deploying podhq-client. Safe to re-run.

alter table public.coach_profiles add column if not exists home_equipment text[];

alter table public.workout_sessions add column if not exists location text not null default 'pod';

alter table public.workout_templates add column if not exists track text not null default 'pod';

-- The original unique (member_id, block_started_at, phase_index, letter)
-- from 0067 has a Postgres-generated name; find it by its columns rather
-- than guessing the name.
do $$
declare
  v_name text;
begin
  select c.conname into v_name
  from pg_constraint c
  where c.conrelid = 'public.workout_templates'::regclass
    and c.contype = 'u'
    and (
      select array_agg(a.attname::text order by a.attname)
      from unnest(c.conkey) as k(attnum)
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    ) = array['block_started_at', 'letter', 'member_id', 'phase_index'];

  if v_name is not null then
    execute format('alter table public.workout_templates drop constraint %I', v_name);
  end if;
end $$;

create unique index if not exists workout_templates_member_track_phase_letter_key
  on public.workout_templates (member_id, track, block_started_at, phase_index, letter);

alter table public.workout_sets add column if not exists duration_actual_seconds int;

alter table public.workout_exercises add column if not exists suggested_exercise_key text;
