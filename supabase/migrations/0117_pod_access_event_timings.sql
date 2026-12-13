-- 2026-12-13: door unlocks feel slow and the cause was being guessed at.
-- Each unlock attempt's per-step durations (ms) are now stored on its
-- pod_access_events row, e.g. {"gps": 2400, "booking": 40, "podhq": 1900,
-- "podhq_steps": {"token": 0, "grant": 35, "group": 420, "open": 1100},
-- "total": 2100}. Durations only, no member data. Null on older rows and on
-- "blocked: ..." refusals.
--
-- Run before deploying podhq-client: its insert names this column.
-- Safe to re-run.

alter table public.pod_access_events add column if not exists timings_ms jsonb;
