-- Croydon's two bookable rooms (2026-12-05), same shape as Hove's
-- (0038): a Gym pod on gym credits and a Recovery Suite on recovery
-- credits, both PDK. Recovery sessions are 45 minutes but booked in
-- 60-minute slots (45 use + 15 changeover; Carl's call, the app only
-- supports 30/60). Hours start at Hove's 6am-10pm; the owner can change
-- hours and capacity in podHQ Setup.
--
-- No PDK door IDs yet (provider_config stays null): the unlock route
-- already fails closed with a clear message for a PDK room without them,
-- and booking at Croydon is blocked in podhq-client until opening day
-- (OPENING_SOON_GYMS in src/lib/gym.ts).

insert into public.pod_resources (gym, resource_key, label, credit_type, slot_duration_minutes, access_provider, pod_capacity, open_hour, close_hour)
values
  ('Croydon', 'gym', 'Gym Pod', 'pod', 60, 'pdk', 1, 6, 22),
  ('Croydon', 'wellness', 'Recovery Suite', 'recovery', 60, 'pdk', 1, 6, 22);

-- Sanity check: expect two Croydon rows.
select id, resource_key, label, credit_type, slot_duration_minutes, open_hour, close_hour
from public.pod_resources
where gym = 'Croydon';
