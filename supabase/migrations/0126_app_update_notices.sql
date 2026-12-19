-- 0126_app_update_notices.sql (2026-12-19)
--
-- "A new version is out" notifications for the member app. podHQ Admin
-- adds a row (one per version, so a release can't be announced twice) and
-- podhq-client's /api/notifications/app-update cron sends it to every
-- Android phone with notifications on. The newest version here also turns
-- on the "Update available" banner for Android installs before 1.3.0.
-- No member data: versions, times and counts only.
--
-- Run in the Supabase SQL editor. Safe to re-run.

create table if not exists public.app_update_notices (
  id bigint generated always as identity primary key,
  platform text not null default 'android' check (platform in ('android', 'ios')),
  version text not null check (version ~ '^\d+(\.\d+){1,2}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  sent_count integer,
  failed_count integer,
  unique (platform, version)
);

-- Service role only: no policies on purpose.
alter table public.app_update_notices enable row level security;
revoke all on public.app_update_notices from anon, authenticated;

-- Sanity check: expect one row, relrowsecurity = true.
select relname, relrowsecurity from pg_class where oid = 'public.app_update_notices'::regclass;
