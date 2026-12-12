-- Hove's PDK system ("Brighton") has no "Booking Access" group — only
-- "Gym Access", "Recovery Access" and "Staff" (checked via the PDK API
-- 2026-12-12) — so every Hove app unlock failed at the group-add step with
-- `PDK group "Booking Access" not found`. Each Hove room now names its own
-- group in provider_config.accessGroup; podHQ's /api/pdk/unlock adds the
-- member to that group and /api/pdk/expire-access removes them from every
-- group the system's rooms use. Rooms without accessGroup (Fairford Leys,
-- Croydon) keep "Booking Access". Data only, no schema change.
--
-- Safe to re-run.

update public.pod_resources
set provider_config = provider_config || '{"accessGroup": "Gym Access"}'::jsonb
where gym = 'Hove' and resource_key = 'gym';

update public.pod_resources
set provider_config = provider_config || '{"accessGroup": "Recovery Access"}'::jsonb
where gym = 'Hove' and resource_key = 'wellness';

select id, resource_key, label, provider_config->>'accessGroup' as access_group
from public.pod_resources
where gym = 'Hove'
order by id;
