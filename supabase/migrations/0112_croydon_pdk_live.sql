-- PDK door IDs for Croydon (2026-12-07), same shape as Hove's 0105 + 0107.
--
-- IDs read from PDK's own API (not the dashboard: its States > health
-- page shows a hardware ID that is not a door ID): accounts API
-- systems/<system> gives the organisation ("customer") 6b0560804d678d37d70b47fd,
-- whose parent is our dealer org (S&D Facilities, 6a22a8790d0d890ad6dfe37f),
-- so the existing recursive dealer-level webhook already covers Croydon.
-- systems.pdk.io cloud-nodes lists one cloud node "Croydon" with three
-- devices: Entrance Door, Gym Door, Sauna Door.
--
-- Croydon is app-only (no GymFlow), so our app owns the "Booking Access"
-- group: app_manages_access_group on, and the expire-access cron removes
-- members 5 minutes after their slot, as at Hove. That group must exist in
-- Croydon's PDK system with a 06:00-22:00 access rule, or unlocks fail.
--
-- Members still can't book at Croydon until it leaves OPENING_SOON_GYMS
-- in podhq-client; staff bookings made in podHQ can be used to test.

insert into public.gym_pdk_mapping (gym, organization_id, system_id, cloud_node_id, app_manages_access_group)
values (
  'Croydon',
  '6b0560804d678d37d70b47fd',
  'c9aab7a6-3498-4b7e-8cbc-f0c756db16a4',
  '7d39dadf-6c0a-4793-a220-7f13397338b1',
  true
);

-- Gym Pod: gym door + shared entrance.
update public.pod_resources
set provider_config = jsonb_build_object(
  'systemId', 'c9aab7a6-3498-4b7e-8cbc-f0c756db16a4',
  'cloudNodeId', '7d39dadf-6c0a-4793-a220-7f13397338b1',
  'deviceId', '5fefcc2b-d7c7-47f0-8011-384fc767827e',
  'entranceDeviceId', '856ee047-f6e2-457c-b831-acaa3b3781e0'
)
where gym = 'Croydon'
  and resource_key = 'gym';

-- Recovery Suite: sauna door + shared entrance.
update public.pod_resources
set provider_config = jsonb_build_object(
  'systemId', 'c9aab7a6-3498-4b7e-8cbc-f0c756db16a4',
  'cloudNodeId', '7d39dadf-6c0a-4793-a220-7f13397338b1',
  'deviceId', 'c03f5876-8c09-415d-b16e-4153d52efbc0',
  'entranceDeviceId', '856ee047-f6e2-457c-b831-acaa3b3781e0'
)
where gym = 'Croydon'
  and resource_key = 'wellness';

-- GPS unlock gate (Carl, 2026-12-07): same as Aylesbury, a member must be
-- within unlock_radius_meters (default 300 m, Aylesbury's value) of the
-- gym to unlock. Coordinates from PDK's own record for Croydon's system and
-- cloud node: 8 Saffron Central Square, CR0 2FT.
update public.pod_resources
set latitude = 51.3793541, longitude = -0.0992032
where gym = 'Croydon';

-- Sanity check: expect one mapping row (app_manages_access_group true) and
-- two Croydon rooms, each with all four IDs.
select gym, organization_id, system_id, cloud_node_id, app_manages_access_group
from public.gym_pdk_mapping
where gym = 'Croydon';

select id, resource_key, label, access_provider, provider_config, latitude, longitude, unlock_radius_meters
from public.pod_resources
where gym = 'Croydon';
