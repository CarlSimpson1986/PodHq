-- Croydon: one PDK access group per room, same as Hove (0114).
--
-- Until now both Croydon rooms used the single "Booking Access" group, whose
-- rule opens Entrance, Gym and Sauna doors, so a Gym Pod booking could also
-- get a member through the Sauna door. Carl (2026-12-16) wants that sorted
-- before Sahir's end-to-end test.
--
-- PDK side FIRST (Croydon system), or every Croydon unlock fails with
-- `PDK group "..." not found`:
--   "Gym Access"      rule: Entrance Door + Gym Door,   06:00-22:00
--   "Recovery Access" rule: Entrance Door + Sauna Door, 06:00-22:00
-- A group grants nothing without its rule (lessons #71/#76).
--
-- After this, /api/pdk/expire-access only cleans up these two groups, so
-- anyone still sitting in "Booking Access" stays there: empty it by hand in
-- PDK (it may still hold the "PodHQ Test" holder from 2026-12-07).
--
-- Data only, no schema change. Safe to re-run.

update public.pod_resources
set provider_config = provider_config || '{"accessGroup": "Gym Access"}'::jsonb
where gym = 'Croydon' and resource_key = 'gym';

update public.pod_resources
set provider_config = provider_config || '{"accessGroup": "Recovery Access"}'::jsonb
where gym = 'Croydon' and resource_key = 'wellness';

-- Expect two rows: gym -> Gym Access, wellness -> Recovery Access.
select id, resource_key, label, provider_config->>'accessGroup' as access_group
from public.pod_resources
where gym = 'Croydon'
order by id;
