-- Croydon's Gym Door was recreated in PDK on 2026-12-07 at 20:28 UTC (after
-- the 0112 door test that evening), which gave it a new device ID. The old
-- one (5fefcc2b-...) now returns 404 "The entity has not been found", so
-- every app unlock of Croydon's Gym Pod has failed since. New ID read from
-- PDK's API (cloud node "Croydon" devices) on 2026-12-16. Entrance and
-- Sauna door IDs are unchanged.
--
-- Data only. Safe to re-run.

update public.pod_resources
set provider_config = provider_config || '{"deviceId": "c2b6b934-52ac-4d9b-a51e-47565c1db0b0"}'::jsonb
where gym = 'Croydon' and resource_key = 'gym';

-- Expect: gym -> c2b6b934-..., wellness -> c03f5876-... (unchanged).
select id, resource_key, provider_config->>'deviceId' as device_id, provider_config->>'accessGroup' as access_group
from public.pod_resources
where gym = 'Croydon'
order by id;
